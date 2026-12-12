/** The shared layout of the page, its ONE entry (11/12/2026): the geometry shapes (from doc-ir), the text size of a
 *  page, the baseline groups, the dominant size, the first word's width, the grid bands, the line moves, the glyph
 *  window, the tracked words. What a family reads of the page's layout without owning it. Held by `../module-boundaries.test.ts`.
 *  NOT here: a family's own thresholds (each family's `rules.ts`). */

export { groupByBaseline } from "./baseline-lines";
export { findDominantSizeByCharacters } from "./dominant-size";
export { measureFirstWordWidth } from "./first-word-width";
export {
  positionKey,
  type CellRect,
  type ClassifiedLine,
  type Fragment,
  type Matrix2D,
  type MergeMap,
  type PdfTableDetection,
  type PdfTableOrigin,
  type TableGrid,
} from "./geometry";
export { findRunGlyphs, sortByBaseline, type GlyphWindowOptions } from "./glyph-window";
export { computeGridBand, computeLineMiddle, isInBand, type GridBand } from "./grid-band";
export { applyMoves, isBlankText, type Move } from "./line-moves";
export { findDominantTextSize } from "./text-size";
export { findTrackedWordGaps, type TrackedWordRules } from "./tracked-words";
