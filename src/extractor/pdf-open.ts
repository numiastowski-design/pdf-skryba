/** The document read ONCE — its pages, its text, its glyphs, its signals —
 *  and the name given to a read that fails.
 *  NOT here: the reading of the file itself (`extractor/pdf-source.ts`,
 *  `tables/detect/pdf-table-detector.ts`), nor any decision on what was read.
 *  The one place the table detector meets the column module: it is handed the columns' prose reading here
 *  (`readProseColumns`), so neither module imports the other's rules. */

import { NO_CAP } from "doc-ir/internal";
import { ReaderError } from "doc-ir";
import { cutAlongInkedEdges, paperAreaOf, readProseColumns } from "../columns";
import { FULL_PAGE_IMAGE_COVERAGE, INLINE_IMAGE_MAX_HEIGHT_RATIO } from "../images";
import { detectPdfPageSignals, type PageSignalRules, type PageTableGrid, type PdfPageSignals } from "../tables";
import type { ExtractionCost } from "./extraction-cost";
import type { GlyphFragment } from "./glyph-positions";
import { readPdfSource } from "./pdf-read";
import type { PdfSource, PdfTextRun } from "./pdf-source";

/** The open document and its text, or a NAMED error. */
export const openPdfSource = async (
  bytes: Uint8Array,
  cost: ExtractionCost,
  // NO CAP by default: the library imposes no page ceiling, the CALLER asks for one.
  pageLimit: number = NO_CAP,
  // Bench probes only (`readPdfSource`'s `firstPages`): read the first pages of a longer document instead of refusing it.
  firstPages?: number,
): Promise<{ source: PdfSource; items: PdfTextRun[][] }> => {
  let items: PdfTextRun[][];
  let source: PdfSource;
  /** Whether one page of the document has text: read once, on the first page without runs (`PdfSourcePage.hasText`, the same reading as the `scanned-page` stage: a page whose runs hold one printable character). */
  let documentHasText: boolean | undefined;
  try {
    // ONE SINGLE READING OF THE DOCUMENT, BEHIND THE BOUNDARY: the detector receives the SAME reading, and the glyphs
    // are rebuilt on already-named operations.
    //
    // `shouldKeepOperators` names the operators of the pages WITH text, and of a page without text when another page has some: that
    // page is no scan, its pictures are published (`pdf-reading.ts`). A scan (no page with text) still pays for no
    // operator at all. Known cost, accepted: when a caller replaces a scanned page by its own reading of it, the
    // pictures of that page were read for nothing; and a scan carrying an OCR layer on one page and no text on the
    // others pays the same for nothing, as does a PDF whose pages hold only control characters (a font without a
    // character map).
    // The glyphs are rebuilt on exactly the pages whose operators are named (`shouldKeepGlyphs` implies `shouldKeepOperators`): one predicate.
    const wantsPage = (
      _pageIndex: number,
      runs: readonly PdfTextRun[],
      _allRuns: readonly (readonly PdfTextRun[])[],
      allHasText: readonly boolean[],
    ): boolean => runs.length > 0 || (documentHasText ??= allHasText.some(Boolean));
    source = await readPdfSource(bytes, {
      cost,
      // THE CEILING IS APPLIED BEFORE A SINGLE PAGE IS READ. A refused document therefore pays for no extraction — that
      // is the whole point of a volume guard. The ceiling is the CALLER's (`pageLimit`, `NO_CAP` when it asked for none).
      onOpen: (pageCount) => {
        if (firstPages !== undefined) return;
        if (pageCount > pageLimit) {
          throw new ReaderError("DOCUMENT_TOO_MANY_PAGES", `pdf has ${pageCount} pages, limit is ${pageLimit}`, {
            pageCount,
          });
        }
      },
      shouldKeepOperators: wantsPage,
      shouldKeepGlyphs: wantsPage,
      firstPages,
    });
    items = source.pages.map((page) => page.runs);
  } catch (error) {
    // ⚠️ AN ALREADY-NAMED ERROR PASSES THROUGH UNTOUCHED: flattened into `EXTRACT_FAILED`, a cap refusal would become
    // indistinguishable from a broken extraction and, worse, RETRIABLE although it is final.
    if (error instanceof ReaderError) throw error;
    // 🔴 A PASSWORD-PROTECTED DOCUMENT IS REFUSED, AND NAMED. Our reader refuses it with the reason `encrypted`
    // (`pdf-source.ts#openDocumentOrRefuse`); a failure whose CLASS name is `PasswordException` is classified the same way.
    // A class name is bounded by construction, so it may be read to classify; the message never is.
    //
    // Not to be confused with the common case: an ENCRYPTED PDF whose user password is EMPTY opens without asking
    // (`pdf-decrypt.ts`). Here opening needs a secret nobody gave us; replaying changes nothing, so FINAL.
    if ((error as Error).name === "PasswordException") {
      throw new ReaderError("DOCUMENT_PASSWORD_PROTECTED", "this PDF is protected by a password");
    }
    // Upstream text never crosses: the error is read to classify, then dropped, its name like its message. The same code
    // covers a damaged file, a refused allocation (possibly a hostile file) and a bug of ours in this `try`, hence a text
    // that does not claim more than "damaged or not a valid PDF". A damaged file is a FAILURE, never published by itself.
    throw new ReaderError("EXTRACT_FAILED", "the file is damaged or is not a valid PDF");
  }
  return { source, items };
};

/** The glyph positions of ONE page: what `readPdfSource` rebuilt for it under `shouldKeepGlyphs`.
 *
 *  One path only: `openPdfSource` passes the same predicate for `shouldKeepGlyphs` as for `shouldKeepOperators` (the pages that carry
 *  text, or any page of a document that has some), so a scan still pays for no operator, and `glyphFragments` is
 *  counted by `readPdfSource`. A page whose glyphs could not be rebuilt (`buildGlyphFragments` refuses LOUDLY an operator it
 *  does not cover rather than guess) reads as `[]` here and keeps its reason in `PdfSourcePage.glyphsUnavailableReason`.
 *
 *  BIAS, chosen and written: the page never fails the document, but it has NO text at all — its words are not
 *  published, only its pictures. The loss is said: `pdf.ts` turns the page's closed reason into a `pdf-text-unread`
 *  notice; the error's own text is read to classify, then dropped. */
export const createGlyphReader =
  (source: PdfSource) =>
  (pageIndex: number): GlyphFragment[] => {
    const page = source.pages[pageIndex];
    return page === undefined || page.glyphsUnavailableReason !== undefined ? [] : page.glyphs;
  };

/** The other families' verdicts the table detector's page walk applies (seal review of 11/12/2026): the walk collects
 *  for every family, each threshold stays its family's. */
export const PAGE_SIGNAL_RULES: PageSignalRules = {
  readProseColumns,
  cutAlongInkedEdges,
  paperAreaOf,
  fullPageImageCoverage: FULL_PAGE_IMAGE_COVERAGE,
  inlineImageMaxHeightRatio: INLINE_IMAGE_MAX_HEIGHT_RATIO,
};

/** The table and scan signals of the pages. The same pass finds the tables AND the pages carrying an invisible OCR layer,
 *  which make the PDF a scan, so a crash here refuses the document: « nothing found » would read an OCR-layer scan as
 *  digital and publish the layer. The crash's own text is dropped. */

export const readPageSignals = async (source: PdfSource, cost: ExtractionCost): Promise<PdfPageSignals> => {
  try {
    // The detector shares this reading: without it, it reopened the document and re-extracted all its text.
    // The visible marks are kept: the page columns read them (`pdf-page-columns.ts`).
    return await detectPdfPageSignals(PAGE_SIGNAL_RULES, source, cost, true);
  } catch (error) {
    if (error instanceof ReaderError) throw error;
    throw new ReaderError("EXTRACT_FAILED", "PDF page signals could not be read");
  }
};

/** The reading the table detector takes when its caller holds bytes only: the operators of the pages that carry text.
 *  It read it itself until 11/12/2026; a reading now takes the page reading's rules (`./pdf-read.ts`), which no module
 *  holds. For tools and tests. */
export const readDetectorSource = (bytes: Uint8Array, cost?: ExtractionCost): Promise<PdfSource> =>
  readPdfSource(bytes, { cost, shouldKeepOperators: (_pageIndex, runs) => runs.length > 0 });

/** Table detection alone, from the bytes, with the columns' prose verdict wired in: the first-party entry's
 *  (`lib/pdf-first-party-reader.ts`), for tools and tests that have no use for the other signals. */
export const detectPdfTableGrids = async (bytes: Uint8Array): Promise<PageTableGrid[]> =>
  (await detectPdfPageSignals(PAGE_SIGNAL_RULES, await readDetectorSource(bytes))).grids;
