/** The vision half of the PDF path: the pages with no digital text sent to a vision reader in batches, and the result
 *  merged back in page order.
 *  NOT here: the digital text layer (`extractor/pdf.ts`), the vision reader itself (the `PageTextReader` the caller passes),
 *  nor any budget that may refuse it (the publisher's application). */

/**
 * `extractPdf` only ever reads a PDF's digital text layer and reports pages with none; this module OCRs those pages and
 * merges the result back in the right page order — needed for a mixed document (a digital page, then scanned ones).
 *
 * The vision reader reads PDF pages natively: no page-to-image rasterization, which would need a native canvas addon.
 * `pdf-lib` (pure JavaScript) only slices out page *ranges* as small PDFs; the vision reader does the actual reading.
 *
 * The confidence and empty-text gates live HERE, not in the page text reader itself: `PageTextReader.readPages` has no way
 * to express "this is a whole scanned page, an empty result is a failure" against "a standalone image can legitimately
 * be mute" — that distinction only exists at this call site.
 */

import { splitIntoChunks } from "../lib/chunk";
import { PDFDocument } from "@cantoo/pdf-lib";

import { ReaderError } from "doc-ir";
import type { ExtractOptions } from "../lib/reader-options";
import type { DocumentNotice } from "doc-ir";
import type { PdfTableDetection } from "../layout/geometry";
import type { IRBlock, IRDoc } from "doc-ir";
import type { PageTextReader } from "doc-ir";
// The PDF shape, not the union of the three: naming the union would pull the declared formats' types into the
// published PDF package.
import type { PdfConservationSource } from "../pipeline/pdf-conservation-source";
import type { RawImage } from "doc-ir/internal";
import { extractPdf, pdfImageUnreadNotices, pdfPartUnreadNotices, pdfTextUnreadNotices } from "./pdf";
import { openPdfObjects } from "./pdf-objects/document";
import { assertObjectStreamsBounded } from "./pdf-objstm-guard";
import { createObjectStreamSource } from "./pdf-objstm-source";
import { pdfPageTabs } from "./pdf-page-tabs";
import type { PdfDocumentFacts } from "./pdf-facts";

/** Pages per vision call, not one call per page: a document with a handful of scanned pages fits in one batch. Heavy
 *  pages are cut by bytes (`OCR_BATCH_MAX_BYTES`). */
const BATCH_SIZE = 10;

/** A scanned page read below this confidence fails the reading (`OCR_LOW_CONFIDENCE`): no page is published nearly
 *  empty. Starting value to calibrate. */
const LOW_CONFIDENCE_THRESHOLD = 0.6;

/** 🔴 SECURITY BOUND: the largest saved size of one batch PDF sent to the page text reader, kept below the vision service's
 *  limits (base64 inflates the payload by a third). A single page above it still goes alone. Starting value to
 *  calibrate. */
export const OCR_BATCH_MAX_BYTES = 12_000_000;

/** OCR'd page text has no structural markers at all (not even the line geometry `pdf.ts` uses for a digital PDF) — a
 *  blank line is the only paragraph-break signal a transcription can be expected to preserve consistently, so that is
 *  what is used here. */
export const textToParagraphs = (text: string): IRBlock[] =>
  text
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .join(" "),
    )
    .filter((paragraph) => paragraph.length > 0)
    .map((paragraph) => ({ kind: "paragraph" as const, inlines: [{ text: paragraph }] }));

/** Copies `pageIndices` of the already-parsed `source` into a fresh PDF. The source is parsed once per document
 *  (in `ocrScannedPages`), not once per batch: a split-heavy document builds many batches. */
const buildBatchPdf = async (source: PDFDocument, pageIndices: number[]): Promise<Uint8Array> => {
  const out = await PDFDocument.create();
  const copiedPages = await out.copyPages(source, pageIndices);
  for (const page of copiedPages) out.addPage(page);
  return out.save();
};

/** Builds the batch PDF for `pages` and, when it exceeds `OCR_BATCH_MAX_BYTES` with more than one page, splits the pages
 *  in two halves recursively. Page order is kept: the batches come out in reading order. */
const boundedBatches = async (
  source: PDFDocument,
  pages: number[],
): Promise<{ pages: number[]; bytes: Uint8Array }[]> => {
  const batchBytes = await buildBatchPdf(source, pages);
  if (batchBytes.length <= OCR_BATCH_MAX_BYTES || pages.length === 1) return [{ pages, bytes: batchBytes }];
  const half = Math.ceil(pages.length / 2);
  return [
    ...(await boundedBatches(source, pages.slice(0, half))),
    ...(await boundedBatches(source, pages.slice(half))),
  ];
};

/** Every batch of `pageIndices`, built before any vision call. The parsed source lives only in here, so it can be
 *  collected while the vision calls run; no page, no parse. */
const planBatches = async (
  bytes: Uint8Array,
  pageIndices: number[],
): Promise<{ pages: number[]; bytes: Uint8Array }[]> => {
  if (pageIndices.length === 0) return [];
  // An owner-password-only PDF (empty user password; standard security handler, ISO 32000-1 §7.6.3) opens in our
  // reader; an empty password lets pdf-lib decrypt it, so the batch is readable. `ignoreEncryption` would copy the pages
  // still encrypted into an unencrypted batch (noise sent to the vision reader).
  // 🔴 `pdf-lib` inflates every object stream of the file with none of our bounds: the bytes are checked first
  // (`pdf-objstm-guard.ts`).
  await assertObjectStreamsBounded(bytes, createObjectStreamSource(openPdfObjects(bytes)));
  const source = await PDFDocument.load(bytes, { password: "" });
  const batches: { pages: number[]; bytes: Uint8Array }[] = [];
  for (const group of splitIntoChunks(pageIndices, BATCH_SIZE)) batches.push(...(await boundedBatches(source, group)));
  return batches;
};

/** OCRs every page in `pageIndices` (0-based, from `scannedPageIndices`) and returns its blocks, keyed by that same index
 *  — so a caller merging into a mixed digital/scanned document can substitute the right pages without losing page order.
 *
 *  Throws `ReaderError("OCR_LOW_CONFIDENCE")` — aborting the whole call, not just the offending page — the moment any page
 *  fails the confidence or empty-text gate: an unreadable scan fails loudly, as a whole-document outcome with a single
 *  diagnosis, never a partial document.
 *
 *  NO FALLBACK. A failed reading never falls back on an invisible OCR layer: a page carrying one belongs to a scan, whose
 *  whole document is read here, and the layer is never published. */
export const ocrScannedPages = async (
  bytes: Uint8Array,
  pageIndices: number[],
  vision: PageTextReader,
  opts?: { languages?: string[] },
): Promise<Map<number, IRBlock[]>> => {
  const results = new Map<number, IRBlock[]>();
  const visionOpts = opts?.languages ? { languages: opts.languages } : undefined;
  for (const { pages: batch, bytes: batchBytes } of await planBatches(bytes, pageIndices)) {
    const pageResults = await vision.readPages({ bytes: batchBytes, mimeType: "application/pdf" }, visionOpts);
    if (pageResults.length !== batch.length) {
      throw new ReaderError(
        "OCR_LOW_CONFIDENCE",
        `vision returned ${pageResults.length} page results for a ${batch.length}-page batch`,
      );
    }
    batch.forEach((pageIndex, batchIndex) => {
      const pageResult = pageResults[batchIndex];
      // A trustworthy confidence must be IN RANGE, not merely "not below the floor": a one-sided check would let NaN and
      // any confidence above 1 (Infinity, from a response like `1e400`) through, since `NaN < 0.6` and
      // `Infinity < 0.6` are both false. Bounded on both sides, NaN is rejected too: every comparison against it is false.
      const isConfidenceInRange =
        pageResult !== undefined && pageResult.confidence >= LOW_CONFIDENCE_THRESHOLD && pageResult.confidence <= 1;
      if (!pageResult || !isConfidenceInRange || pageResult.text.trim().length === 0) {
        throw new ReaderError(
          "OCR_LOW_CONFIDENCE",
          `page ${pageIndex}: confidence=${pageResult?.confidence ?? "n/a"}, textLength=${pageResult?.text.length ?? 0}`,
        );
      }
      results.set(pageIndex, textToParagraphs(pageResult.text));
    });
  }
  return results;
};

/** 🔴 A FILE NO PAGE OF WHICH COULD BE READ IS NOT PUBLISHED: no page has text, at least one is unread, and the vision
 *  reader will not read them (`aiOff`). Refused as a file that could not be read — not as a scan, even when the other
 *  pages are scans (no pictures of scans beside empty tabs). With the vision reader on, every page sent comes back with
 *  text or the reading fails as a whole (`ocrScannedPages`), so nothing is left to refuse after it. */
function refuseUnreadFile(aiOff: boolean, nothingHasText: boolean, unreadPageCount: number): void {
  if (aiOff && nothingHasText && unreadPageCount > 0)
    throw new ReaderError("EXTRACT_FAILED", "no page of the PDF could be read");
}

type PdfExtraction = Awaited<ReturnType<typeof extractPdf>>;

/** The error a failed vision reading becomes: its own code kept, the file's counts carried; another error is `cause`. */
const aiReadingFailure = (error: unknown, counts: { pageCount: number; scannedPageCount: number }): ReaderError =>
  error instanceof ReaderError
    ? new ReaderError(error.code, error.message, counts)
    : new ReaderError("UNKNOWN", "the AI reading failed", counts, { cause: error });

/** For a text-conservation check: the digital text as read, and the pages whose runs are not text we can check
 *  (`toRead`: a scan's layer is not published). */
const conservationSourceOf = (
  textSource: PdfExtraction["textSource"],
  toRead: readonly number[],
): PdfConservationSource => ({
  runs: textSource.runs,
  deliberateRemovals: textSource.deliberateRemovals,
  excludedPages: new Set(toRead),
  // For a check made tab by tab.
  deliberateRemovalsByPage: textSource.deliberateRemovalsByPage,
  // The second reading of a letters control, beside the word verdict.
  letterReading: textSource.reference,
});

/** The three loss notices, composed again after a vision reading. */
const LOSS_NOTICES: ReadonlySet<DocumentNotice["kind"]> = new Set([
  "pdf-image-unread",
  "pdf-text-unread",
  "pdf-part-unread",
]);

/** The notices and the pictures kept once a vision reading replaced the pages of `replaced`: the three loss notices are
 *  composed again without those pages; every other notice passes through (a withheld table: only a page kept as digital
 *  holds a detected table). */
const keptAfterAiReading = (
  replaced: ReadonlySet<number>,
  extraction: Pick<PdfExtraction, "imageLossByPage" | "textUnreadByPage" | "unreadObjectsByPage"> & {
    [Field in "images" | "pagesOfImage" | "notices"]: PdfExtraction[Field] | undefined;
  },
): { keptNotices: DocumentNotice[] | undefined; keptImages: PdfExtraction["images"] } => {
  const { images, pagesOfImage, imageLossByPage, textUnreadByPage, unreadObjectsByPage, notices } = extraction;
  // A page whose text could not be read and that the vision reader read is no loss either.
  const kept = [
    ...(notices ?? []).filter((notice) => !LOSS_NOTICES.has(notice.kind)),
    ...(pdfImageUnreadNotices(imageLossByPage, replaced) ?? []),
    ...(pdfTextUnreadNotices(textUnreadByPage, replaced) ?? []),
    ...(pdfPartUnreadNotices(unreadObjectsByPage, replaced) ?? []),
  ];
  const keptNotices = kept.length > 0 ? kept : undefined;
  const keptImages = images?.filter((image) => {
    const placedOn = pagesOfImage?.get(image.sha256);
    return placedOn === undefined || [...placedOn].some((pageIndex) => !replaced.has(pageIndex));
  });
  return { keptNotices, keptImages };
};

/** The full PDF path, digital and scanned or mixed: extracts the digital text layer, OCRs whichever pages have none, and
 *  merges both in original page order — one tab per page, digital or scanned alike.
 *
 *  `tableDetections` passes through from `extractPdf` unchanged — computed once there, against the digital text layer
 *  only (a scanned page has none, so it never contributes one), never recomputed here. */
export const extractPdfWithVision = async (
  bytes: Uint8Array,
  vision: PageTextReader,
  opts?: ExtractOptions,
): Promise<{
  document: IRDoc;
  images?: RawImage[];
  tableDetections?: PdfTableDetection[];
  /** The notices of `extractPdf`, passed through — after a vision reading, its loss notices composed again without the
   *  pages the vision reading replaced; absent when there is none. */
  notices?: DocumentNotice[];
  /** The document's page count, known on opening (the row says « 12 pages »). */
  pageCount: number;
  /** How many pages are scanned, read or not: the pages with NO text at all, or every page of a scan carrying an
   *  invisible OCR layer (the vision reader reads them all). Absent when none: a digital PDF. */
  scannedPages?: number;
  /** What the file says about itself (`pdf-facts.ts`), passed through from `extractPdf`. */
  documentFacts: PdfDocumentFacts;
  conservationSource: PdfConservationSource;
}> => {
  const {
    pages,
    images,
    pagesOfImage,
    scannedPageIndices,
    ocrLayerPageIndices,
    tableDetections,
    textSource,
    documentFacts,
    notices,
    imageLossByPage,
    textUnreadByPage,
    unreadObjectsByPage,
  } = await extractPdf(bytes, opts?.pageLanguage, opts?.limits === undefined ? undefined : { limits: opts.limits });
  const language = opts?.pageLanguage ?? "en";
  const pageCount = pages.length;
  // 🔴 A SCAN: a PDF whose EVERY page has no text (one page included: a diagram exported as a picture reads the same),
  // or that carries an invisible OCR layer on ANY page. A PDF has no « scan » marker, and a scanner's own OCR is often
  // wrong (« 12 OOO EUROS »): that layer is never published. A document with text and a few pages with none (a cover, a
  // diagram) is NOT a scan: its pages without text are read when the vision reader is on, else published as they are.
  // 🔴 AN UNREAD PAGE IS NEVER A SCAN: a page with no text because its text could not be READ (`textUnreadByPage`) still
  // goes to the vision reader when it is on (it is in `scannedPageIndices`), but it makes no PDF a scan and is counted in
  // no « scanned » figure; its loss is said by a `pdf-text-unread` notice.
  const unreadPages = scannedPageIndices.filter((pageIndex) => textUnreadByPage.has(pageIndex));
  const hasOcrLayer = (ocrLayerPageIndices?.length ?? 0) > 0;
  const nothingHasText = pageCount > 0 && scannedPageIndices.length === pageCount;
  const isScan = (nothingHasText && unreadPages.length === 0) || hasOcrLayer;
  // The vision reader reads the WHOLE scan, so the whole scan is « scanned »; else only the pages without text.
  // `shouldReadAllPages` sends every page of a PDF that has text too: the vision reading replaces the text layer (never when `canUseOcr`
  // is false).
  const isReadAll = opts?.shouldReadAllPages === true && opts.canUseOcr !== false;
  const toRead = isScan || isReadAll ? pages.map((_, pageIndex) => pageIndex) : scannedPageIndices;
  const conservationSource = conservationSourceOf(textSource, toRead);
  // The scanned count: the pages with no text at all, unread pages left out — not the pages the vision reader was asked
  // to read. A PDF with an invisible OCR layer counts every page, as the vision reader reads them all, its unread pages
  // excepted.
  const scannedPages = (hasOcrLayer ? pageCount : scannedPageIndices.length) - unreadPages.length;
  // The one shape of the answer; the three exits differ only by the blocks, the pictures and notices kept, and the scan count.
  const result = (
    blocks: IRDoc,
    kept: { images: typeof images; notices: typeof notices },
    extra: { scannedPages?: number } = {},
  ) => ({
    document: blocks,
    ...(kept.images ? { images: kept.images } : {}),
    ...(tableDetections ? { tableDetections } : {}),
    ...(kept.notices ? { notices: kept.notices } : {}),
    pageCount,
    ...extra,
    documentFacts,
    conservationSource,
  });
  if (toRead.length === 0) return result(pdfPageTabs(pages, language, opts?.labels), { images, notices });
  const scanned = scannedPages > 0 ? { scannedPages } : {};

  refuseUnreadFile(opts?.canUseOcr === false, nothingHasText, unreadPages.length);

  // 🔴 OCR IS ON REQUEST: a caller that passes `canUseOcr: false` publishes what the file gives, except a scan, which is refused
  // until a vision reader reads it. One page limit serves every PDF (in `extractPdf`): a scan has none of its own.
  if (opts?.canUseOcr === false && isScan && opts.shouldReturnScansAsImages !== true) {
    throw new ReaderError("SCANNED_PDF_NEEDS_AI_OCR", `${scannedPages} scanned pages, AI OCR is off`, {
      pageCount,
      scannedPageCount: scannedPages,
    });
  }
  // The pages without text are published as they are, their pictures included (`pdf-page-stages.ts`).
  if (opts?.canUseOcr === false) {
    return result(pdfPageTabs(pages, language, opts?.labels), { images, notices }, scanned);
  }

  // A refused or failed reading keeps its code and carries the file's counts. What the vision service itself threw is not
  // ours: our sentence replaces its text, and the error rides as `cause` for the caller to classify; this library reads
  // nothing of it.
  const ocrByPage = await ocrScannedPages(bytes, toRead, vision, opts).catch((error: unknown) => {
    throw aiReadingFailure(error, { pageCount, scannedPageCount: scannedPages });
  });
  const merged = pages.map((digitalBlocks, pageIndex) => ocrByPage.get(pageIndex) ?? digitalBlocks);
  // The images of a page the vision reading replaced were never to be published: not counted as lost, and not published
  // (they were read with the page, `pdf-open.ts`; one also placed on a kept page stays).
  const { keptNotices, keptImages } = keptAfterAiReading(new Set(ocrByPage.keys()), {
    images,
    pagesOfImage,
    imageLossByPage,
    textUnreadByPage,
    unreadObjectsByPage,
    notices,
  });
  return result(
    pdfPageTabs(merged, language, opts?.labels),
    {
      images: keptImages && keptImages.length > 0 ? keptImages : undefined,
      notices: keptNotices,
    },
    scanned,
  );
};
