/** THE LAST ROW PAST THE FRAME, measured and added: under a ruled grid, a row drawn under some of its columns only.
 *  Whether it is one is a case family's (`../families/foot-row-past-frame.ts`); this file measures its facts and adds
 *  the row. Pure: a grid, the page's fragments and lines in, a grid out. Called by: `./grid-refinements.ts`. */
import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { mergeIntervals } from "../detect/intervals";
import { rowRulingOf } from "../detect/row-ruling";
import { MAX_SEPARATOR_THICKNESS } from "../detect/vector-grid";
import { FOOT_ROW_PAST_FRAME, type FootRowFacts } from "../families/foot-row-past-frame";

/** A line this close to a boundary, a grid's bottom or a foot is at it. Starting value to calibrate: the specimen's
 *  lines lie within 0.4 pt of the grid's boundaries; its rows are 10.8 pt high. */
const AT_PT = 1;

type Vertical = Extract<ClassifiedLine, { orientation: "vertical" }>;
type Horizontal = Extract<ClassifiedLine, { orientation: "horizontal" }>;

const isThin = (line: ClassifiedLine): boolean => (line.thickness ?? 0) <= MAX_SEPARATOR_THICKNESS;

/** The median of `values`. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** The deepest foot shared by thin verticals that stand on column boundaries and run from the grid's bottom down past
 *  it, with the boundaries they stand on; `undefined` when no vertical does. */
function sharedFoot(grid: TableGrid, verticals: readonly Vertical[]): { foot: number; columns: number[] } | undefined {
  const bottom = grid.rowBoundaries[grid.rowBoundaries.length - 1]!;
  const below = grid.colBoundaries.flatMap((x) => {
    const line = verticals.find(
      (vertical) =>
        Math.abs(vertical.x - x) <= AT_PT && vertical.yMax >= bottom - AT_PT && vertical.yMin < bottom - AT_PT,
    );
    return line === undefined ? [] : [{ x, foot: line.yMin }];
  });
  const groups = below.map(({ foot }) => below.filter((other) => Math.abs(other.foot - foot) <= AT_PT));
  const largest = groups.reduce<typeof below>((best, group) => (group.length > best.length ? group : best), []);
  if (largest.length === 0) return undefined;
  return { foot: Math.min(...largest.map(({ foot }) => foot)), columns: largest.map(({ x }) => x) };
}

/** The family's facts under `grid`, with the foot measured; `undefined` when no vertical runs below it. */
function footRowFacts(
  grid: TableGrid,
  fragments: readonly Fragment[],
  lines: readonly ClassifiedLine[],
): { facts: FootRowFacts; foot: number } | undefined {
  const thin = lines.filter(isThin);
  const shared = sharedFoot(
    grid,
    thin.filter((line): line is Vertical => line.orientation === "vertical"),
  );
  if (shared === undefined) return undefined;
  const { rowBoundaries: rows, colBoundaries: cols } = grid;
  const bottom = rows[rows.length - 1]!;
  const from = Math.min(...shared.columns);
  const to = Math.max(...shared.columns);
  const spans = thin
    .filter((line): line is Horizontal => line.orientation === "horizontal" && Math.abs(line.y - shared.foot) <= AT_PT)
    .map((line) => ({ low: line.xMin, high: line.xMax }));
  const band = fragments.filter((fragment) => {
    const centreY = fragment.y + fragment.height / 2;
    const centreX = fragment.x + fragment.width / 2;
    return (
      fragment.text.trim().length > 0 &&
      centreY < bottom &&
      centreY > shared.foot &&
      centreX >= cols[0]! &&
      centreX <= cols[cols.length - 1]!
    );
  });
  const isInside = (fragment: Fragment): boolean => fragment.x >= from && fragment.x + fragment.width <= to;
  const heights = rows.slice(1).map((low, row) => rows[row]! - low);
  return {
    foot: shared.foot,
    facts: {
      rows: heights.length,
      ruledBoundaries: rowRulingOf(grid, lines, []).ruledBoundaries,
      verticalsBelow: shared.columns.length,
      depthShare: (bottom - shared.foot) / median(heights),
      isClosed: mergeIntervals(spans, AT_PT).some((run) => run.low <= from + AT_PT && run.high >= to - AT_PT),
      textInside: band.filter(isInside).length,
      textOutside: band.filter((fragment) => !isInside(fragment)).length,
    },
  };
}

/** `grid` with its last row past the frame added, when the family reads one under it. */
export function withFootRowPastFrame(
  grid: TableGrid,
  fragments: readonly Fragment[],
  lines: readonly ClassifiedLine[],
): TableGrid {
  const measured = footRowFacts(grid, fragments, lines);
  if (measured === undefined || !FOOT_ROW_PAST_FRAME.applies(measured.facts)) return grid;
  return { ...grid, rowBoundaries: [...grid.rowBoundaries, measured.foot] };
}
