/**
 * The vector grids REFINED by the page's text and lines, once `tables/detect/vector-grid.ts` has built them: the doubled edge of a
 * thick rail merged into one boundary, Word's shading edges folded onto their rule, a header row set above the first
 * rule added, the banded tables put in place of their grey rows. Also the one scoping rule « the fragments inside a grid's row extent » these refinements and the
 * detector's second opinion share.
 * Not here: building the grids (`tables/detect/vector-grid.ts`), the merges (`tables/detect/merged-cells.ts`), the detector's stages
 * (`../detect/pdf-table-detector.ts`, its caller). Pure: grids, fragments and lines in, grids out.
 * Called by: the detector (`../detect/pdf-table-detector.ts`).
 */
import { computeMaximum, computeMinimum } from "../../util";
import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { findBandedTables } from "./banded-table";
import { withHeaderRowAbove, withRowBelow } from "./header-above-grid";
import type { PaintedBox } from "../detect/hidden-repaints";
import { foldGridRowEdges, foldGridShadingEdges, isOnRule, verticalRulesAcross } from "./shading-edges";
import { mergeDoubledBoundaries } from "./straddled-boundaries";
import { withPartialSeparators } from "./partial-separators";
import { splitRuledBlanks, withRuledFields } from "./ruled-fields";
import { SAME_LINE_PT } from "../rules";
import { withoutHighlightRows } from "./highlight-rows";
import { withoutThinEmptyRows } from "./thin-rows";
import { withFootRowPastFrame } from "./foot-row";

/** Two column boundaries of a vector grid at most this far apart (pt, inclusive), with no fragment centre between them,
 *  are the doubled edge of ONE thick rail and merge (`./straddled-boundaries.ts`). Starting value to calibrate,
 *  between doubled rails (up to 3.84 pt) and the narrowest real column with text (4.73 pt, kept by the fragment-centre
 *  guard anyway). The value is ALSO capped by geometry: an inner merge lands at the pair's midpoint, and
 *  `tables/detect/merged-cells.ts` only recognises a boundary within `SAME_POSITION_PT` of a painted stroke — past twice that, the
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
 *  (`straddled-boundaries.ts`), after the separators that run under part of a grid are added (`partial-separators.ts`),
 *  then Word's shading edges folded onto their rule, rows and columns (`shading-edges.ts`),
 *  and a header row set above the first rule added (`header-above-grid.ts`). The guard reads what the geometry reads: rotated runs stay out of
 *  `fragmentsByLine` (their boxes are false), and only the fragments inside a grid's row extent can veto a merge — prose
 *  elsewhere on the page says nothing about the grid's rails (same scoping as `gridHoldsItsContent`). Centres are built
 *  per grid, only when one exists. */
function withMergedDoubledRails(
  grids: readonly TableGrid[],
  fragmentsByLine: readonly Fragment[][],
  lines: readonly ClassifiedLine[],
): TableGrid[] {
  const flatFragments = fragmentsByLine.flat();
  return grids.map((built) => {
    const grid = withHeaderRowAbove(
      foldGridRowEdges(
        withRuledFields(withPartialSeparators(built, lines, flatFragments), lines, flatFragments),
        lines,
        flatFragments,
      ),
      flatFragments,
      grids,
    );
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
    const onRule = isOnRule(verticalRulesAcross(grid, lines));
    const merged = mergeDoubledBoundaries(columns, fragmentCenters, DOUBLED_RAIL_MAX_GAP_PT, crosses, onRule);
    return { ...grid, colBoundaries: foldGridShadingEdges({ ...grid, colBoundaries: merged }, lines, fragmentCenters) };
  });
}

/**
 * The vector grids with the page's BANDED TABLES added (`./banded-table.ts`): each with its header row above and its
 * white last row below when the text reads as one, in place of the vector grids it covers (each grey row of it, read
 * alone). Ordered top to bottom.
 */
function withBandedTables(
  grids: readonly TableGrid[],
  fills: readonly PaintedBox[],
  fragmentsByLine: readonly Fragment[][],
): TableGrid[] {
  const fragments = fragmentsByLine.flat();
  // A vector grid that touches a banded table must lie inside one of its grey rows (that row, read alone): any other
  // means the page draws structure across or inside the white rows — a table shaded all over, or bordered tables
  // stacked between shaded headers (12-orn p101) — and the vector grids keep the page.
  const top = (grid: TableGrid): number => grid.rowBoundaries[0]!;
  const bottom = (grid: TableGrid): number => grid.rowBoundaries[grid.rowBoundaries.length - 1]!;
  const left = (grid: TableGrid): number => grid.colBoundaries[0]!;
  const right = (grid: TableGrid): number => grid.colBoundaries[grid.colBoundaries.length - 1]!;
  const overlaps = (a: TableGrid, b: TableGrid): boolean =>
    top(a) > bottom(b) && bottom(a) < top(b) && left(a) < right(b) && right(a) > left(b);
  // Each with its header row above and its white last row below, never into another grid of the page.
  const found = findBandedTables(fills, fragments);
  const others = [...grids, ...found.map(({ grid }) => grid)];
  const extended = found
    .map(({ grid, greyRows }) => ({
      grid: withRowBelow(withHeaderRowAbove(grid, fragments, others), fragments, others),
      greyRows,
    }))
    .filter(({ grid, greyRows }) =>
      grids
        .filter((vector) => overlaps(vector, grid))
        .every((vector) =>
          greyRows.some(
            ([above, below]) => top(vector) <= above + SAME_LINE_PT && bottom(vector) >= below - SAME_LINE_PT,
          ),
        ),
    )
    .map(({ grid }) => grid);
  if (extended.length === 0) return [...grids];
  const kept = grids.filter((grid) => !extended.some((band) => overlaps(grid, band)));
  return [...kept, ...extended].sort((a, b) => top(b) - top(a));
}

/** The detector's one entry: the built vector grids, rails merged and shading folded, then the banded tables added. */
export function refineGrids(
  built: readonly TableGrid[],
  fragmentsByLine: readonly Fragment[][],
  lines: readonly ClassifiedLine[],
  fills: readonly PaintedBox[],
): TableGrid[] {
  // A frame whose foot is a ruled answer column splits there first (`./ruled-fields.ts`): the rails and rows below are
  // read on each part.
  const flatFragments = fragmentsByLine.flat();
  const whole = built.flatMap((grid) => splitRuledBlanks(grid, lines, flatFragments));
  // Then a case family: a row boundary only a text highlight draws goes (`./highlight-rows.ts`).
  const split = withoutHighlightRows(whole, fills, flatFragments, lines);
  // Last, two case families: a strip read as a row of its own goes into its neighbour (`./thin-rows.ts`), then a last
  // row drawn under some columns only joins the grid (`./foot-row.ts`).
  return withBandedTables(withMergedDoubledRails(split, fragmentsByLine, lines), fills, fragmentsByLine).map((grid) =>
    withFootRowPastFrame(withoutThinEmptyRows(grid, flatFragments, lines), flatFragments, lines),
  );
}
