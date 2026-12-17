/** How a grid's rows are ruled: which row boundaries a thin rule crosses, which rows the page draws as closed boxes.
 *  Facts for the case families (`../families/index.ts#GridFacts`), measured where the page's lines still are.
 *  Decides: nothing, it counts. NOT here: what the counts mean (`../families/ruled-list.ts`).
 *  Called by: `./pdf-table-detector.ts`. */
import type { CellRect, ClassifiedLine, TableGrid } from "doc-ir/internal";
import { mergeIntervals } from "./intervals";

/** Starting values to calibrate (16/12/2026). A Word cell border is 0.48 pt; a band of colour is no rule. */
const MAX_RULE_THICKNESS = 2;
/** How far a rule or a box edge may lie from the grid's boundary and still be it. */
const EDGE_TOLERANCE = 2;
/** Starting value to calibrate (17/12/2026): the share of a grid's height a side line must cover to draw its side. Measured
 *  on the one-column regions of the fixtures: drawn outlines 0.98 to 1.0 (38-SOP p3, 10-lpc, 18-vie-privee, 02-jvmalin);
 *  open sides 0 to 0.72 (10-lpc « A6 », « A7 », « A8 », a rule on one edge only). */
const MIN_SIDE_COVER = 0.9;

export interface RowRuling {
  /** Row boundaries, the top and bottom of the grid included, that a thin rule crosses from side to side. */
  readonly ruledBoundaries: number;
  /** Rows the page draws as ONE closed box as wide as the grid (`./intersection-cells.ts#findCellsByIntersection`). */
  readonly closedRows: number;
  /** The grid's outline is drawn — its top and bottom ruled, both sides inked over `MIN_SIDE_COVER` of its height — and
   *  no row boundary inside it is: one box drawn around the whole region (a Word paragraph border around several
   *  paragraphs, painted one box per paragraph, 38-SOP p3). */
  readonly outlined: boolean;
}

const near = (a: number, b: number): boolean => Math.abs(a - b) <= EDGE_TOLERANCE;

/** The ruling of `grid`'s rows, from the page's lines and its closed boxes. */
export function rowRulingOf(grid: TableGrid, lines: readonly ClassifiedLine[], boxes: readonly CellRect[]): RowRuling {
  const { rowBoundaries: rows, colBoundaries: cols } = grid;
  const left = cols[0]!;
  const right = cols[cols.length - 1]!;
  // The thin horizontal lines, kept once: each row boundary then reads only these (review of 16/12/2026).
  const thin = lines.filter(
    (line): line is Extract<ClassifiedLine, { orientation: "horizontal" }> =>
      line.orientation === "horizontal" && (line.thickness ?? 0) <= MAX_RULE_THICKNESS,
  );
  const isRuled = (y: number): boolean =>
    mergeIntervals(
      thin.flatMap((line) => (near(line.y, y) ? [{ low: line.xMin, high: line.xMax }] : [])),
      EDGE_TOLERANCE,
    ).some((run) => run.low <= left + EDGE_TOLERANCE && run.high >= right - EDGE_TOLERANCE);
  // The grid-wide boxes, kept once: the boxes of a grid of V by H lines are up to V×H (review of 16/12/2026).
  const wide = boxes.filter((box) => near(box.xLeft, left) && near(box.xRight, right));
  const isClosed = (top: number, bottom: number): boolean =>
    wide.some((box) => near(box.yTop, top) && near(box.yBottom, bottom));
  // The sides: thin vertical lines along the grid's left and right edges, the share of its height they cover.
  const sideCover = (x: number): number =>
    mergeIntervals(
      lines.flatMap((line) =>
        line.orientation === "vertical" && (line.thickness ?? 0) <= MAX_RULE_THICKNESS && near(line.x, x)
          ? [{ low: line.yMin, high: line.yMax }]
          : [],
      ),
      EDGE_TOLERANCE,
    ).reduce((sum, run) => sum + Math.max(0, Math.min(run.high, rows[0]!) - Math.max(run.low, rows.at(-1)!)), 0) /
    (rows[0]! - rows.at(-1)!);
  const ruled = rows.map(isRuled);
  return {
    ruledBoundaries: ruled.filter(Boolean).length,
    outlined:
      ruled[0] === true &&
      ruled.at(-1) === true &&
      !ruled.slice(1, -1).some(Boolean) &&
      sideCover(left) >= MIN_SIDE_COVER &&
      sideCover(right) >= MIN_SIDE_COVER,
    closedRows: rows.slice(1).filter((bottom, row) => isClosed(rows[row]!, bottom)).length,
  };
}
