/**
 * The geometric reading of a page, one file per decision, re-exported here so that a caller keeps a single import.
 * This file decides nothing.
 *
 * The family is pure: it takes numbers (segments already in page space, fragments already positioned) and returns a
 * structure. PDF decoding stays upstream, in `extractor/`: walking the operators of a content stream, following the
 * graphics state stack and the text state, and rebuilding page coordinates through the current transformation matrix
 * (ISO 32000-1 §8.3, §9.3). That is format decoding, and it needs its own tests there. Keeping the two apart lets the
 * layout decisions (tolerances, what counts as a grid) be tested with coordinates written by hand, without a PDF.
 *
 * Abstention is a first-order output. It has three shapes today: a `PdfTableOrigin` of `"no-grid"`, an `undefined`
 * grid when none can be built, and a non-empty `CellAssignment.ambiguous`. They are not unified yet: a measurement
 * must first say which contract holds.
 *
 * Coordinates are PDF user space (ISO 32000-1 §8.3.2.3): y grows upwards, so reading top to bottom means y
 * DECREASING, and `rowBoundaries` is sorted descending.
 */

export type { PdfTableDetection, PdfTableOrigin } from "doc-ir";
export type {
  CellRect,
  ClassifiedLine,
  Fragment,
  LineSegment,
  MergedCell,
  MergeMap,
  Matrix2D,
  TableGrid,
} from "doc-ir/internal";
export { clusterPositions } from "../tables/detect/position-clusters";
export {
  applyMatrix,
  classifyLineSegment,
  composeMatrix,
  IDENTITY_MATRIX,
  positionKey,
  subpathsToSegments,
  translateMatrix,
} from "doc-ir/internal";
export { buildGridFromVectorLines, buildGridsFromVectorLines, removeImageFrames } from "../tables/detect/vector-grid";
export { findCellsByIntersection, isBoxesInVoidsRegion } from "../tables/detect/intersection-cells";
export {
  buildGridFromAlignedRows,
  detectAlignedColumns,
  hasWeakTabularitySignal,
  identifyAlignedTableLines,
} from "../tables/detect/aligned-grid";
export {
  assignFragmentsToCells,
  groupFragmentsIntoRowBands,
  groupFragmentsIntoVisualLines,
} from "../tables/detect/fragment-cells";
export { findDominantTextSize } from "./text-size";
export {
  detectColumnGutter,
  hasRepeatedSecondRhythm,
  looksLikeTextColumns,
  measureVerticalRhythm,
} from "./column-discriminant";
