/**
 * The pages door of the package (`pdf-skryba/pages`): what a caller that reads some pages another way builds on — the
 * pages as read, which pages are scans or have no text, the document composed with some pages replaced, and some pages
 * written as a PDF of their own (and the size such a copy would have).
 */

export {
  composePdfReading,
  planPdfReading,
  readPdfPages,
  type PdfPagesReading,
  type PdfReading,
  type PdfReadingPlan,
} from "../extractor/pdf-reading";
export { copyPdfPages, openPdfPageCopier, type PdfPageCopier } from "../extractor/pdf-page-copy";
export type { ExtractOptions } from "../model/reader-options";
