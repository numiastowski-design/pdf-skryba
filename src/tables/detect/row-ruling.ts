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

export interface RowRuling {
  /** Row boundaries, the top and bottom of the grid included, that a thin rule crosses from side to side. */
  readonly ruledBoundaries: number;
  /** Rows the page draws as ONE closed box as wide as the grid (`./intersection-cells.ts#findCellsByIntersection`). */
  readonly closedRows: number;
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
  return {
    ruledBoundaries: rows.filter(isRuled).length,
    closedRows: rows.slice(1).filter((bottom, row) => isClosed(rows[row]!, bottom)).length,
  };
}
