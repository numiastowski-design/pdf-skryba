/**
 * The vector grids REFINED by the page's text and lines, once `vector-grid.ts` has built them: the doubled edge of a
 * thick rail merged into one boundary, Word's shading edges folded onto their rule, a header row set above the first
 * rule added. Also the one scoping rule « the fragments inside a grid's row extent » these refinements and the
 * detector's second opinion share.
 * Not here: building the grids (`./vector-grid.ts`), the merges (`./merged-cells.ts`), the detector's stages
 * (`../extractor/pdf-table-detector.ts`, its caller). Pure: grids, fragments and lines in, grids out.
 */
import { computeMaximum, computeMinimum } from "../lib/extent";
import type { ClassifiedLine, Fragment, TableGrid } from "./geometry";
import { withHeaderRowAbove } from "./header-above-grid";
import { foldGridRowEdges, foldGridShadingEdges } from "./shading-edges";
import { mergeDoubledBoundaries } from "./straddled-boundaries";

/** Two column boundaries of a vector grid at most this far apart (pt, inclusive), with no fragment centre between them,
 *  are the doubled edge of ONE thick rail and merge (`layout/straddled-boundaries.ts`). Starting value to calibrate,
 *  between doubled rails (up to 3.84 pt) and the narrowest real column with text (4.73 pt, kept by the fragment-centre
 *  guard anyway). The value is ALSO capped by geometry: an inner merge lands at the pair's midpoint, and
 *  `merged-cells.ts` only recognises a boundary within `SAME_POSITION_PT` of a painted stroke — past twice that, the
 *  midpoint belongs to no stroke and every row reads a colspan across it, collapsing the table. */
const DOUBLED_RAIL_MAX_GAP_PT = 4;

/** How far it is worth LOOKING at a pair of tight boundaries (the short-circuit below). It is not a decision threshold:
 *  beyond `DOUBLED_RAIL_MAX_GAP_PT`, only a pair that TEXT CROSSES collapses, and crossed slivers stay under this width.
 *  Starting value to calibrate. */
const MAX_NARROW_COLUMN_LOOK_PT = 12;

/** The non-blank fragments whose baseline sits inside the grid's row extent — the ONE scoping rule the second opinion
 *  and the doubled-rail guard share. */
export function fragmentsInRowExtent(grid: TableGrid, fragments: readonly Fragment[]): Fragment[] {
  const bottom = computeMinimum(grid.rowBoundaries, (boundary) => boundary);
  const top = computeMaximum(grid.rowBoundaries, (boundary) => boundary);
  return fragments.filter((fragment) => fragment.y >= bottom && fragment.y <= top && fragment.text.trim().length > 0);
}

/** The vector grids with the doubled edge of each thick rail merged into ONE column boundary
 *  (`straddled-boundaries.ts`), then Word's shading edges folded onto their rule, rows and columns (`shading-edges.ts`),
 *  and a header row set above the first rule added (`header-above-grid.ts`). The guard reads what the geometry reads: rotated runs stay out of
 *  `fragmentsByLine` (their boxes are false), and only the fragments inside a grid's row extent can veto a merge — prose
 *  elsewhere on the page says nothing about the grid's rails (same scoping as `gridHoldsItsContent`). Centres are built
 *  per grid, only when one exists. */
export function withMergedDoubledRails(
  grids: readonly TableGrid[],
  fragmentsByLine: readonly Fragment[][],
  lines: readonly ClassifiedLine[],
): TableGrid[] {
  const flatFragments = fragmentsByLine.flat();
  return grids.map((built) => {
    const grid = withHeaderRowAbove(foldGridRowEdges(built, lines, flatFragments), flatFragments, grids);
    const columns = grid.colBoundaries;
    // Short-circuit: no pair of consecutive boundaries within `MAX_NARROW_COLUMN_LOOK_PT` means nothing to merge and no
    // centres to build. The bound is that of the LOOK, not of the merge: a CROSSED pair collapses beyond
    // `DOUBLED_RAIL_MAX_GAP_PT`, so it still has to be looked at.
    const isNarrow = (boundary: number, at: number) =>
      at > 0 && Math.abs(boundary - columns[at - 1]!) <= MAX_NARROW_COLUMN_LOOK_PT;
    if (!columns.some(isNarrow)) return grid;
    const inExtent = fragmentsInRowExtent(grid, flatFragments);
    const fragmentCenters = inExtent.map((fragment) => fragment.x + fragment.width / 2);
    // The text PASSES OVER the pair: a fragment starts before its lower boundary and ends after the upper one.
    const crosses = (low: number, high: number) => inExtent.some((f) => f.x < low && f.x + f.width > high);
    const merged = mergeDoubledBoundaries(columns, fragmentCenters, DOUBLED_RAIL_MAX_GAP_PT, crosses);
    return { ...grid, colBoundaries: foldGridShadingEdges({ ...grid, colBoundaries: merged }, lines, fragmentCenters) };
  });
}
