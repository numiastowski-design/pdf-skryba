/** TWO RULED TABLES SIDE BY SIDE ARE TWO TABLES. The vote of `./vector-grid.ts` admits every vertical that covers its
 *  extent, so two tables standing at the same height come out as ONE grid: the white gutter between them becomes an
 *  empty column, and the row boundaries of both tables are pooled, so each table's rows are cut at the other's heights
 *  (06 p9, 15/12/2026: « SOCIAL SCIENCES » and « HUMANITIES », 17 and 10 rows, published as one table of 26 rows whose
 *  right half spanned rows).
 *
 *  THE RULE, read on the ink alone: an inner column of the grid that NO painted line crosses, anywhere in the grid's
 *  height, and that holds NO text, is a gutter, not a column. The grid splits there, and each side keeps the row
 *  boundaries its OWN horizontals draw (a rule covering `MIN_COVERAGE` of that side's width).
 *  Each side must be a CLOSED table at the gutter: a vertical rule at the gutter's edge runs down `MIN_COVERAGE` of that
 *  side's own rows (06 p9: 288.05 and 324.05, one piece per row, both sides). An empty spacer column of ONE table
 *  (« 2024 » | spacer | « 2023 », rules drawn cell by cell) has no such vertical, and is not a split point (review of
 *  15/12/2026).
 *  ABSTENTION: a side left with fewer than `MIN_BOUNDARIES` rows or columns does not split at that column (a table ruled
 *  by its verticals alone has no horizontal over any column, so no side of it has rows); a gap further right is still
 *  tried. A diagram of boxes in voids keeps the grid whole: the caller refuses it whole.
 *  Measured on 06 p9: the gutter is 36.5 pt wide (287.8 to 324.3); its two neighbours are crossed by 19 and 11 rules.
 *
 *  Decides: where a vector grid splits into tables side by side. NOT here: the vote (`./vector-grid.ts`), the merges
 *  (`./merged-cells.ts`), the reading order of the parts (`images/pdf-region-order.ts`: left to right in a band).
 *  PURE. Called by: the detector (`./pdf-table-detector.ts`). */
import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { CLUSTER_TOLERANCE, MIN_BOUNDARIES } from "./position-clusters";
import { MIN_COVERAGE } from "./rules";

type Horizontal = Extract<ClassifiedLine, { orientation: "horizontal" }>;
type Vertical = Extract<ClassifiedLine, { orientation: "vertical" }>;

/** The share of [low, high] that the pieces of rule on one line cover, each piece given as its [from, to], clipped. */
const coveredShare = (pieces: readonly (readonly [number, number])[], low: number, high: number): number => {
  const clipped = pieces
    .map(([from, to]) => [Math.max(from, low), Math.min(to, high)] as const)
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let reach = low;
  for (const [from, to] of clipped) {
    if (to <= reach) continue;
    covered += to - Math.max(from, reach);
    reach = to;
  }
  return high > low ? covered / (high - low) : 0;
};

/** The row boundaries of `grid` that the horizontals draw across `MIN_COVERAGE` of [low, high]. */
const rowsDrawnAcross = (grid: TableGrid, horizontals: readonly Horizontal[], low: number, high: number): number[] =>
  grid.rowBoundaries.filter(
    (boundary) =>
      coveredShare(
        horizontals
          .filter((line) => Math.abs(line.y - boundary) <= CLUSTER_TOLERANCE)
          .map((line) => [line.xMin, line.xMax] as const),
        low,
        high,
      ) >= MIN_COVERAGE,
  );

/** Is a side closed at `x`: do the verticals there run down `MIN_COVERAGE` of its rows' height? */
const isClosedAt = (verticals: readonly Vertical[], x: number, rows: readonly number[]): boolean =>
  coveredShare(
    verticals
      .filter((line) => Math.abs(line.x - x) <= CLUSTER_TOLERANCE)
      .map((line) => [line.yMin, line.yMax] as const),
    rows.at(-1)!,
    rows[0]!,
  ) >= MIN_COVERAGE;

/** The grid cut at its first gutter column — the leftmost empty column that passes every test, the ones before it
 *  skipped — left part first; `undefined` when it has none. */
function splitAtGutter(
  grid: TableGrid,
  horizontals: readonly Horizontal[],
  verticals: readonly Vertical[],
  fragments: readonly Fragment[],
): [TableGrid, TableGrid] | undefined {
  const columns = grid.colBoundaries;
  const top = grid.rowBoundaries[0]!;
  const bottom = grid.rowBoundaries[grid.rowBoundaries.length - 1]!;
  const inHeight = horizontals.filter(
    (line) => line.y <= top + CLUSTER_TOLERANCE && line.y >= bottom - CLUSTER_TOLERANCE,
  );
  const texts = fragments.filter((f) => f.text.trim() !== "" && f.y <= top && f.y >= bottom);
  // An inner column: at least one column stays on each side.
  for (let column = 1; column + 2 < columns.length; column += 1) {
    const low = columns[column]! + CLUSTER_TOLERANCE;
    const high = columns[column + 1]! - CLUSTER_TOLERANCE;
    if (high <= low) continue;
    if (inHeight.some((line) => line.xMin < high && line.xMax > low)) continue;
    if (texts.some((f) => f.x < high && f.x + f.width > low)) continue;
    const leftColumns = columns.slice(0, column + 1);
    const rightColumns = columns.slice(column + 1);
    const leftRows = rowsDrawnAcross(grid, inHeight, leftColumns[0]!, leftColumns.at(-1)!);
    const rightRows = rowsDrawnAcross(grid, inHeight, rightColumns[0]!, rightColumns.at(-1)!);
    // Both tests judge THIS gap only: an empty spacer column of one table fails them, and a gutter further right may
    // still pass (counter-review of 15/12/2026).
    if (leftRows.length < MIN_BOUNDARIES || rightRows.length < MIN_BOUNDARIES) continue;
    if (!isClosedAt(verticals, leftColumns.at(-1)!, leftRows) || !isClosedAt(verticals, rightColumns[0]!, rightRows))
      continue;
    return [
      { rowBoundaries: leftRows, colBoundaries: leftColumns },
      { rowBoundaries: rightRows, colBoundaries: rightColumns },
    ];
  }
  return undefined;
}

/** Every grid with each gutter column split off (`splitAtGutter`), the parts left to right in place of the grid. */
export function splitSideBySideGrids(
  grids: readonly TableGrid[],
  lines: readonly ClassifiedLine[],
  fragments: readonly Fragment[],
  /** A grid the caller keeps whole: a diagram of boxes in voids (`./intersection-cells.ts#isBoxesInVoidsRegion`) is
   *  refused whole; split, each box would pass for a one-cell table. */
  keepsWhole: (grid: TableGrid) => boolean = () => false,
): TableGrid[] {
  const horizontals = lines.filter((line): line is Horizontal => line.orientation === "horizontal");
  const verticals = lines.filter((line): line is Vertical => line.orientation === "vertical");
  const split = (grid: TableGrid): TableGrid[] => {
    const parts = splitAtGutter(grid, horizontals, verticals, fragments);
    return parts === undefined ? [grid] : [parts[0], ...split(parts[1])];
  };
  return grids.flatMap((grid) => (keepsWhole(grid) ? [grid] : split(grid)));
}
