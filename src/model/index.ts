/** The shapes the PDF path passes around, its ONE entry (11/12/2026): positioned items, lines and runs, zones, the
 *  facts of a document, the reader's options, the conservation source. Shapes only: no decision lives here.
 *  NOT here: every decision taken on these shapes (each family). */

export { type PdfConservationSource, type ReferenceTextRun } from "./pdf-conservation-source";
export { type PdfDocumentFacts } from "./pdf-facts";
export {
  toFragment,
  type ImageAnchor,
  type ImageCandidate,
  type Line,
  type LostPlace,
  type PageRegion,
  type PdfExtractResult,
  type PdfLinkSpan,
  type PositionedItem,
  type TextRun,
  type TextSourceRun,
} from "./pdf-model";
export { type ExtractOptions } from "./reader-options";
export { type CutStep, type DeclaredZone, type ReadSegment, type RowForm, type RowPlace } from "./zones";
