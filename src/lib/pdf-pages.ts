/**
 * The pages door of the package (`pdf-skryba/pages`): what a library that reads scanned pages elsewhere builds on — the
 * pages as read, which pages a page-text reader would read, the document composed with some pages replaced, and some
 * pages written as a PDF of their own. The AI reading itself is not in this package (the `pdf-vizyr` library).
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
export type { ExtractOptions } from "./reader-options";
