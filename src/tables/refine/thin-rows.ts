/** THE THIN EMPTY ROWS OF A RULED GRID, measured and merged: a strip between two rows that the grid read as a row of
 *  its own. Whether a row is one is a case family's (`../families/thin-empty-rows.ts`); this file measures its facts and
 *  drops one of its boundaries: the one no rule draws, the strip's edge, so that the drawn rule stays the row boundary.
 *  Pure: a grid, the page's fragments and lines in, a grid out. Called by: `./grid-refinements.ts`. */
import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { groupFragmentsIntoRowBands } from "../detect/fragment-cells";
import { mergeIntervals } from "../detect/intervals";
import { MAX_SEPARATOR_THICKNESS } from "../detect/vector-grid";
import { THIN_EMPTY_ROWS } from "../families/thin-empty-rows";

/** A thin rule this close to a boundary draws it. Starting value to calibrate: tighter than the thinnest strip measured
 *  (2.44 pt, 05-canada p16), so that the rule of a strip's other edge is never read as this one's. */
const RULE_AT_BOUNDARY_PT = 0.5;

/** The median of `values`, 0 for none. */
function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/** Does a thin rule draw the row boundary at `y` across the grid, from `left` to `right`? */
function ruledAcross(lines: readonly ClassifiedLine[], y: number, left: number, right: number): boolean {
  const spans = lines.flatMap((line) =>
    line.orientation === "horizontal" &&
    (line.thickness ?? 0) <= MAX_SEPARATOR_THICKNESS &&
    Math.abs(line.y - y) <= RULE_AT_BOUNDARY_PT
      ? [{ low: line.xMin, high: line.xMax }]
      : [],
  );
  return mergeIntervals(spans, RULE_AT_BOUNDARY_PT).some(
    (run) => run.low <= left + RULE_AT_BOUNDARY_PT && run.high >= right - RULE_AT_BOUNDARY_PT,
  );
}

/** `grid` with each thin empty row merged into a neighbour: the boundary dropped is the row's one that no rule draws,
 *  its top when both or neither are drawn; the grid's own top and bottom always stay. */
export function withoutThinEmptyRows(
  grid: TableGrid,
  fragments: readonly Fragment[],
  lines: readonly ClassifiedLine[],
): TableGrid {
  const rows = grid.rowBoundaries;
  if (rows.length < 3) return grid;
  const left = grid.colBoundaries[0]!;
  const right = grid.colBoundaries[grid.colBoundaries.length - 1]!;
  const top = rows[0]!;
  const bottom = rows[rows.length - 1]!;
  const inside = fragments.filter((fragment) => {
    const centre = fragment.x + fragment.width / 2;
    return (
      fragment.text.trim().length > 0 && centre >= left && centre <= right && fragment.y >= bottom && fragment.y <= top
    );
  });
  const textSize = median(inside.map((fragment) => fragment.height));
  const bands = groupFragmentsIntoRowBands(inside, rows);
  const last = rows.length - 1;
  const dropped = new Set<number>();
  for (const [row, band] of bands.entries()) {
    if (!THIN_EMPTY_ROWS.applies({ height: rows[row]! - rows[row + 1]!, textSize, glyphs: band.length })) continue;
    const isTopOpen = row > 0;
    const isBottomOpen = row + 1 < last;
    const isTopRuled = ruledAcross(lines, rows[row]!, left, right);
    const isBottomRuled = ruledAcross(lines, rows[row + 1]!, left, right);
    const dropsBottom = !isTopOpen || (isBottomOpen && isTopRuled && !isBottomRuled);
    if (dropsBottom && isBottomOpen) dropped.add(row + 1);
    else if (isTopOpen) dropped.add(row);
  }
  if (dropped.size === 0) return grid;
  return { ...grid, rowBoundaries: rows.filter((_, index) => !dropped.has(index)) };
}
