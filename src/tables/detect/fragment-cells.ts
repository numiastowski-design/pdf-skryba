/** Where each fragment of a page lands once a grid is known: its row band, its cell, and whether that placement is
 *  ambiguous; plus the "same y ⇒ same visual line" rule every caller shares.
 *  Not here: how the grid is found (`./vector-grid.ts`, `./aligned-grid.ts`), which cells are merged
 *  (`./merged-cells.ts`), nor the cell text itself (`tables/render/cell-text.ts`).
 *  Called by: `../refine/header-above-grid.ts`, `../render/pdf-table-render.ts`, and the detector through `../index.ts`. */

import { groupByBaseline } from "../../layout/baseline-lines";
import type { CellAssignment, Fragment, MergeMap, TableGrid } from "doc-ir/internal";
import { SAME_LINE_PT } from "../rules";

/** The "same y ⇒ same visual line" rule for callers that group fragments per line while keeping each fragment apart,
 *  with its own x and width (what column clustering needs), rather than merging a line into one text string (what
 *  paragraph reconstruction needs). Kept in one place so that the grouping rule has one definition. */
export function groupFragmentsIntoVisualLines(fragments: readonly Fragment[]): Fragment[][] {
  // Geometric reading order, not content stream order: the predicates built on these lines measure gaps between the
  // fragments of one line, and must give the same verdict on two pages laid out alike whatever the producer's order.
  // The grouping sorts strictly, groups, then sorts inside; a single comparator with a tolerance would not be
  // transitive.
  return groupByBaseline(
    fragments.filter((fragment) => fragment.text.length > 0),
    SAME_LINE_PT,
  );
}

/** A fragment edge within this many PDF points of a boundary is « at » it, not « across » it, in the ambiguity check:
 *  a boundary built as the exact midpoint between two lines (`./aligned-grid.ts#buildGridFromAlignedRows`) grazes an
 *  ordinary fragment's edge by construction, which is no real straddle. */
const STRADDLE_TOLERANCE = SAME_LINE_PT;

/** The band this ordinate falls in, or `undefined` when it falls in none: an abstention the compiler makes every
 *  reader test, where a `-1` sentinel would type-check as an index. */
const findBandIndex = (value: number, boundaries: readonly number[], isAscending: boolean): number | undefined => {
  const count = boundaries.length - 1;
  for (let i = 0; i < count; i++) {
    const low = isAscending ? boundaries[i]! : boundaries[i + 1]!;
    const high = isAscending ? boundaries[i + 1]! : boundaries[i]!;
    if (value >= low && value <= high) return i;
  }
  return undefined;
};

/** The band a value fell in or, when it fell in none (a floating-point edge of contiguous bands), the end band it is
 *  nearer to: the first when it sits on the first band's side of that band's middle, else the last. */
const clampBandIndex = (
  bandIndex: number | undefined,
  value: number,
  boundaries: readonly number[],
  lastBandIndex: number,
  isAscending: boolean,
): number => {
  if (bandIndex !== undefined) return bandIndex;
  const firstBandMiddle = (boundaries[0]! + boundaries[1]!) / 2;
  const isNearFirstBand = isAscending ? value <= firstBandMiddle : value >= firstBandMiddle;
  return isNearFirstBand ? 0 : lastBandIndex;
};

/** The fragments of each row band (between two consecutive row boundaries), by the band their vertical centre falls
 *  into: a wrapped cell's second visual line lands in the SAME band as its first, because both sit between the same
 *  two boundaries. A fragment outside every band is not returned. This is a row-only step, not a replacement for
 *  `assignFragmentsToCells`: the borderless fallback needs logical rows before it has any column boundaries. */
export function groupFragmentsIntoRowBands(
  fragments: readonly Fragment[],
  rowBoundaries: readonly number[],
): Fragment[][] {
  const bands: Fragment[][] = rowBoundaries.slice(0, -1).map(() => []);
  for (const fragment of fragments) {
    const centerY = fragment.y + fragment.height / 2;
    for (let row = 0; row < rowBoundaries.length - 1; row++) {
      const top = rowBoundaries[row]!;
      const bottom = rowBoundaries[row + 1]!;
      if (centerY <= top && centerY >= bottom) {
        bands[row]!.push(fragment);
        break;
      }
    }
  }
  return bands;
}

/** The cell of every fragment, by its centre, and the conservation check of the placement: the fragments whose box
 *  crosses into another cell (`ambiguous`) and those outside the grid (`outside`); see `CellAssignment` for what they
 *  mean. Landing in no band is not the useful signal: bands are contiguous across the grid's bounds by construction,
 *  so that only happens at floating-point edges.
 *  Generic on the fragment type: a caller that passes glyphs (with their `paintCount`) gets them back as they are in
 *  the cells, not flattened to `Fragment`. */
export function assignFragmentsToCells<T extends Fragment>(
  fragments: readonly T[],
  grid: TableGrid,
  merge?: MergeMap,
): CellAssignment<T> {
  const { rowBoundaries, colBoundaries } = grid;
  const rowCount = rowBoundaries.length - 1;
  const columnCount = colBoundaries.length - 1;
  // A grid with exactly one boundary on an axis has no real row or column, yet the bounds test can still hold (xMin
  // === xMax lets a fragment whose coordinate matches exactly through): there is no cell to place it in. The grid
  // builders require MIN_BOUNDARIES first, but this function is exported and has no such contract. A grid with no
  // real cell explains nothing: every fragment goes to `outside`.
  if (rowCount < 1 || columnCount < 1) return { cells: [], ambiguous: [], outside: [...fragments] };

  const xMin = colBoundaries[0]!;
  const xMax = colBoundaries[colBoundaries.length - 1]!;
  const yMin = rowBoundaries[rowBoundaries.length - 1]!;
  const yMax = rowBoundaries[0]!;

  const cells: T[][][] = Array.from({ length: rowCount }, () => Array.from({ length: columnCount }, () => [] as T[]));
  const ambiguous: T[] = [];
  const outside: T[] = [];

  /** The identity of the cell that holds a slot, merges included, on both axes. With no merge map each slot is its
   *  own cell.
   *  Used by the ambiguity check: a fragment that overruns onto a slot merged with its own crosses no boundary, and
   *  reporting it ambiguous would fold a readable table back to flat text. Both axes matter: a label of a row-merged
   *  header crosses the separator of the two header levels.
   *  The check is here rather than on the output: filtering `ambiguous` afterwards would rebuild the same geometry
   *  elsewhere. */
  const identifyCellAt = (row: number, column: number): number =>
    merge?.ownerAt[row]?.[column] ?? row * columnCount + column;

  for (const fragment of fragments) {
    const centerX = fragment.x + fragment.width / 2;
    const centerY = fragment.y + fragment.height / 2;
    const isInsideBounds = centerX >= xMin && centerX <= xMax && centerY >= yMin && centerY <= yMax;
    if (!isInsideBounds) {
      outside.push(fragment);
      continue;
    }

    const row = findBandIndex(centerY, rowBoundaries, false);
    const column = findBandIndex(centerX, colBoundaries, true);
    // Contiguous bands spanning [xMin, xMax] × [yMin, yMax] make an abstention here a floating-point edge, not a real
    // gap: the fragment is clamped to the nearest band rather than dropped, so that no text is lost even there.
    const clampedRow = clampBandIndex(row, centerY, rowBoundaries, rowCount - 1, false);
    const clampedColumn = clampBandIndex(column, centerX, colBoundaries, columnCount - 1, true);
    cells[clampedRow]![clampedColumn]!.push(fragment);

    // The ambiguity check: does the fragment's box, not just its centre, cross into a DIFFERENT row or column band
    // than the one it was assigned to? A merged cell's content, or a wrapped line whose height passes the next row
    // boundary, shows up this way. The box is shrunk by STRADDLE_TOLERANCE first (see there).
    const rowStart = findBandIndex(fragment.y + fragment.height - STRADDLE_TOLERANCE, rowBoundaries, false);
    const rowEnd = findBandIndex(fragment.y + STRADDLE_TOLERANCE, rowBoundaries, false);
    const columnStart = findBandIndex(fragment.x + STRADDLE_TOLERANCE, colBoundaries, true);
    const columnEnd = findBandIndex(fragment.x + fragment.width - STRADDLE_TOLERANCE, colBoundaries, true);
    const ownCell = identifyCellAt(clampedRow, clampedColumn);
    const isStraddling =
      (rowStart !== undefined && identifyCellAt(rowStart, clampedColumn) !== ownCell) ||
      (rowEnd !== undefined && identifyCellAt(rowEnd, clampedColumn) !== ownCell) ||
      (columnStart !== undefined && identifyCellAt(clampedRow, columnStart) !== ownCell) ||
      (columnEnd !== undefined && identifyCellAt(clampedRow, columnEnd) !== ownCell);
    if (isStraddling) ambiguous.push(fragment);
  }

  return { cells, ambiguous, outside };
}
