/** A PDF read into its pages, and what a reader of scanned pages needs to finish the job elsewhere.
 *  Decides: which pages are scans and which a page-text reader would read (`planPdfReading`); the document composed
 *  from the pages, some of them replaced by another reading (`composePdfReading`); the reading without any AI
 *  (`extractPdf`): a scan is refused (`SCANNED_PDF_NEEDS_AI_OCR`) unless the caller takes its pages as pictures, a file
 *  no page of which could be read is refused (`EXTRACT_FAILED`), pages without text are published as they are.
 *  NOT here: the digital text layer (`extractor/pdf.ts`), the AI reading of scanned pages (the `pdf-vision` library,
 *  which builds on `readPdfPages`, `planPdfReading`, `composePdfReading` and `copyPdfPages`). */

import { ReaderError } from "doc-ir";
import type { DocumentNotice, IRBlock, IRDoc } from "doc-ir";
import type { RawImage } from "doc-ir/internal";

import type { PdfTableDetection } from "../layout/geometry";
import type { ExtractOptions } from "../lib/reader-options";
// The PDF shape, not the union of the three: naming the union would pull the declared formats' types into the
// published PDF package.
import type { PdfConservationSource } from "../pipeline/pdf-conservation-source";
import { extractPdf as extractPages, pdfImageUnreadNotices, pdfPartUnreadNotices, pdfTextUnreadNotices } from "./pdf";
import type { PdfDocumentFacts } from "./pdf-facts";
import { pdfPageTabs } from "./pdf-page-tabs";

/** The pages of a PDF as read, before any composition. */
export type PdfPagesReading = Awaited<ReturnType<typeof extractPages>>;

/** What reading a PDF gives. */
export interface PdfReading {
  document: IRDoc;
  images?: RawImage[];
  tableDetections?: PdfTableDetection[];
  /** The notices of the reading; after pages were replaced by another reading, its loss notices composed again without
   *  them; absent when there is none. */
  notices?: DocumentNotice[];
  /** The document's page count, known on opening (the row says « 12 pages »). */
  pageCount: number;
  /** How many pages are scanned: the pages with NO text at all, or every page of a scan carrying an invisible OCR layer.
   *  Absent when none: a digital PDF. */
  scannedPages?: number;
  /** What the file says about itself (`pdf-facts.ts`). */
  documentFacts: PdfDocumentFacts;
  conservationSource: PdfConservationSource;
}

/** Which pages are scans, and which pages a page-text reader would read. */
export interface PdfReadingPlan {
  /** 0-based, in page order: every page of a scan (or of any PDF when every page is asked), else the pages with no text. */
  readonly toRead: readonly number[];
  /** A PDF whose every page has no text, or that carries an invisible OCR layer on any page. */
  readonly isScan: boolean;
  /** The figure `scannedPages` reports. */
  readonly scannedPages: number;
  /** Pages with no text because their text could not be READ: never a scan, said by a `pdf-text-unread` notice. */
  readonly unreadPages: readonly number[];
  /** No page has text. */
  readonly nothingHasText: boolean;
}

/** The pages of `bytes`, read (the digital text layer, the pictures, the notices), not yet composed. */
export const readPdfPages = (bytes: Uint8Array, opts?: ExtractOptions): Promise<PdfPagesReading> =>
  extractPages(bytes, opts?.pageLanguage, opts?.limits === undefined ? undefined : { limits: opts.limits });

/** 🔴 A SCAN: a PDF whose EVERY page has no text (one page included: a diagram exported as a picture reads the same), or
 *  that carries an invisible OCR layer on ANY page. A PDF has no « scan » marker, and a scanner's own OCR is often wrong
 *  (« 12 OOO EUROS »): that layer is never published. A document with text and a few pages with none (a cover, a diagram)
 *  is NOT a scan. 🔴 AN UNREAD PAGE IS NEVER A SCAN: a page with no text because its text could not be READ still goes to
 *  a page-text reader, but it makes no PDF a scan and is counted in no « scanned » figure.
 *  `everyPage`: every page would be read, the text layer of the others replaced. */
export const planPdfReading = (reading: PdfPagesReading, everyPage = false): PdfReadingPlan => {
  const { pages, scannedPageIndices, ocrLayerPageIndices, textUnreadByPage } = reading;
  const pageCount = pages.length;
  const unreadPages = scannedPageIndices.filter((pageIndex) => textUnreadByPage.has(pageIndex));
  const hasOcrLayer = (ocrLayerPageIndices?.length ?? 0) > 0;
  const nothingHasText = pageCount > 0 && scannedPageIndices.length === pageCount;
  const isScan = (nothingHasText && unreadPages.length === 0) || hasOcrLayer;
  const toRead = isScan || everyPage ? pages.map((_, pageIndex) => pageIndex) : scannedPageIndices;
  // A PDF with an invisible OCR layer counts every page, its unread pages excepted.
  const scannedPages = (hasOcrLayer ? pageCount : scannedPageIndices.length) - unreadPages.length;
  return { toRead, isScan, scannedPages, unreadPages, nothingHasText };
};

/** For a text-conservation check: the digital text as read, and the pages whose runs are not text we can check. */
const conservationSourceOf = (
  textSource: PdfPagesReading["textSource"],
  excluded: readonly number[],
): PdfConservationSource => ({
  runs: textSource.runs,
  deliberateRemovals: textSource.deliberateRemovals,
  excludedPages: new Set(excluded),
  deliberateRemovalsByPage: textSource.deliberateRemovalsByPage,
  letterReading: textSource.reference,
});

/** The three loss notices, composed again after pages were replaced. */
const LOSS_NOTICES: ReadonlySet<DocumentNotice["kind"]> = new Set([
  "pdf-image-unread",
  "pdf-text-unread",
  "pdf-part-unread",
]);

/** The document of `reading`, the pages of `replaced` (0-based) taking the blocks given there. A replaced page's losses
 *  are no losses, and its pictures are not published (one also placed on a kept page stays). Without `replaced`, the
 *  pages as read, scans excluded from the conservation check. */
export const composePdfReading = (
  reading: PdfPagesReading,
  plan: PdfReadingPlan,
  opts?: ExtractOptions,
  replaced?: ReadonlyMap<number, IRBlock[]>,
): PdfReading => {
  const { pages, images, pagesOfImage, tableDetections, textSource, documentFacts, notices } = reading;
  const language = opts?.pageLanguage ?? "en";
  const conservationSource = conservationSourceOf(textSource, plan.toRead);
  const base = {
    pageCount: pages.length,
    ...(plan.toRead.length > 0 && plan.scannedPages > 0 ? { scannedPages: plan.scannedPages } : {}),
    ...(tableDetections ? { tableDetections } : {}),
    documentFacts,
    conservationSource,
  };
  if (replaced === undefined || replaced.size === 0)
    return {
      document: pdfPageTabs(pages, language, opts?.labels),
      ...(images ? { images } : {}),
      ...(notices ? { notices } : {}),
      ...base,
    };
  const gone = new Set(replaced.keys());
  const kept = [
    ...(notices ?? []).filter((notice) => !LOSS_NOTICES.has(notice.kind)),
    ...(pdfImageUnreadNotices(reading.imageLossByPage, gone) ?? []),
    ...(pdfTextUnreadNotices(reading.textUnreadByPage, gone) ?? []),
    ...(pdfPartUnreadNotices(reading.unreadObjectsByPage, gone) ?? []),
  ];
  const keptImages = images?.filter((image) => {
    const placedOn = pagesOfImage?.get(image.sha256);
    return placedOn === undefined || [...placedOn].some((pageIndex) => !gone.has(pageIndex));
  });
  const merged = pages.map((blocks, pageIndex) => replaced.get(pageIndex) ?? blocks);
  return {
    document: pdfPageTabs(merged, language, opts?.labels),
    ...(keptImages && keptImages.length > 0 ? { images: keptImages } : {}),
    ...(kept.length > 0 ? { notices: kept } : {}),
    ...base,
  };
};

/** A PDF read without any AI. 🔴 A FILE NO PAGE OF WHICH COULD BE READ IS NOT PUBLISHED: no page has text and at least
 *  one is unread — refused as a file that could not be read, not as a scan. A scan is refused
 *  (`SCANNED_PDF_NEEDS_AI_OCR`: its pages need an AI reading, the `pdf-vision` library) unless the caller takes its
 *  pages as pictures (`shouldReturnScansAsImages`). Pages without text in a document with text are published as they
 *  are, their pictures included. */
export const extractPdf = async (bytes: Uint8Array, opts?: ExtractOptions): Promise<PdfReading> => {
  const reading = await readPdfPages(bytes, opts);
  const plan = planPdfReading(reading);
  if (plan.toRead.length > 0 && plan.nothingHasText && plan.unreadPages.length > 0)
    throw new ReaderError("EXTRACT_FAILED", "no page of the PDF could be read");
  if (plan.isScan && opts?.shouldReturnScansAsImages !== true)
    throw new ReaderError("SCANNED_PDF_NEEDS_AI_OCR", `${plan.scannedPages} scanned pages, no AI reading here`, {
      pageCount: reading.pages.length,
      scannedPageCount: plan.scannedPages,
    });
  return composePdfReading(reading, plan, opts);
};
