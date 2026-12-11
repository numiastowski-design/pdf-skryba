/** THE TABLE READING OF A PDF PAGE, as one module: the only door the rest of the library uses to reach it.
 *  Decides nothing itself: it names what the module offers. Inside, one folder per stage:
 *   - `detect/`: the page walk over the operators and the page signals (`detect/pdf-table-detector.ts`); the grid
 *     from painted lines, from cell intersections, from aligned columns; merged cells, underlines, and the assignment
 *     of glyphs to cells;
 *   - `refine/`: the retouches of a found grid (shaded bands, a header above it, doubled rules, shading edges);
 *   - `render/`: a grid and its glyphs turned into document blocks (cell text, lists and paragraphs in a cell);
 *   - `coordinates/`: a table read from the coordinates of its text alone, without rules;
 *   - `ir/`: the folding of a header cut into lines, on the document blocks;
 *   - `rules.ts`: the thresholds two stages or more share; each stage keeps its own in its `rules.ts` (`rules-stages.test.ts`).
 *  NOT here: what a table competes with on a page (`extractor/pdf-page-tables.ts`, `rows/pdf-row-zones.ts`), the
 *  page columns (`columns/page-columns.ts`), whose prose-column verdict the detector is handed (`ProseColumnRules`).
 *  The boundary is held by `../module-boundaries.test.ts`. */

export {
  buildGridFromAlignedRows,
  detectAlignedColumns,
  hasWeakTabularitySignal,
  identifyAlignedTableLines,
} from "./detect/aligned-grid";
export {
  assignFragmentsToCells,
  groupFragmentsIntoRowBands,
  groupFragmentsIntoVisualLines,
} from "./detect/fragment-cells";
export { findCellsByIntersection, isBoxesInVoidsRegion } from "./detect/intersection-cells";
export { detectMergedCells } from "./detect/merged-cells";
export { clusterPositions } from "./detect/position-clusters";
export { withoutUnderlines } from "./detect/underlines";
export { buildGridFromVectorLines, buildGridsFromVectorLines, removeImageFrames } from "./detect/vector-grid";
export {
  detectPdfPageSignals,
  walkPage,
  type BlockImage,
  type InlineImage,
  type PageTableGrid,
  type PdfPageSignals,
} from "./detect/pdf-table-detector";
export type { PageSignalRules } from "./detect/page-signal-rules";
export type { ProseColumnRules } from "./detect/prose-column-cut";
export { fragmentsInRowExtent, refineGrids } from "./refine/grid-refinements";
export { documentWordsOf } from "./render/document-words";
export { claimingRegions } from "./render/image-claims";
export { renderTableRegion } from "./render/pdf-table-render";
export { coordinateTable, isWordSpaceCut, type CoordinateTable } from "./coordinates/coordinate-table";
export { foldLayeredHeaders } from "./ir/table-leading-bands";
