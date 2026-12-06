/** WHERE A COLUMN LINE ENDS: under the last thing standing beside it, not only at a white across the whole page (the
 *  owner, 06/12/2026: « une horizontale ne doit pas forcément faire toute la page »): the white under its columns is that
 *  horizontal. The full-width search
 *  (`./page-columns.ts`) only stops a line on a corridor: on `sd-5832532` p3 a photo's caption fills the left of the
 *  page under the columns, no white crosses the page, and the right gutter ran down to the page's foot, the footer read
 *  in the last column.
 *  Decides: how far down a line's columns go (its top stays the search's).  NOT here: finding the lines, the corridors.
 *  PURE: no I/O, no clock, no randomness. */

import type { Obstacle } from "./column-sides";

/** Starting value to calibrate, measured on `sd-5832532` p3 (06/12/2026, 9 pt body): what stands this close to the
 *  line, on either side, is its columns' edge (the columns' right edges 10 pt from the gutter, the iPad's 20 pt, the
 *  footer's left edge 84 pt).
 *  Tried then dropped: ending the line at the first white four lines tall on its sides. A block under the right column
 *  after a corridor-sized white belongs to it (booklet p13, `./page-columns.test.ts`), and the footer stands out of reach
 *  anyway. */
const REACH_EM = 3;

interface ColumnLine {
  x: number;
  top: number;
  bottom: number;
}

/** Each line ended under the lowest box beside it; a line with nothing beside it is left as it is. */
export function endAtHorizontals(
  lines: readonly ColumnLine[],
  obstacles: readonly Obstacle[],
  emPt: number,
): ColumnLine[] {
  const reach = REACH_EM * emPt;
  return lines.map((line) => {
    const beside = obstacles.filter(
      (box) =>
        box.yMax > line.bottom &&
        box.yMin < line.top &&
        ((box.xMax <= line.x && box.xMax >= line.x - reach) || (box.xMin >= line.x && box.xMin <= line.x + reach)),
    );
    if (beside.length === 0) return line;
    // The left column's every line counts, a short last one too (it ends far from the gutter, out of reach).
    // Its lines of text only: a photo beside the gutter is no column of lines (`sd-5832532` p3: the iPad would have
    // widened it to its caption).
    const leftEdge = Math.min(
      ...beside.filter((box) => box.kind === "text" && box.xMax <= line.x).map((box) => box.xMin),
    );
    const leftColumn = obstacles.filter(
      (box) =>
        box.kind === "text" &&
        box.yMax > line.bottom &&
        box.yMin < line.top &&
        box.xMax <= line.x &&
        box.xMin >= leftEdge - emPt,
    );
    const lowest = Math.min(...[...beside, ...leftColumn].map((box) => box.yMin));
    return { x: line.x, top: line.top, bottom: Math.max(line.bottom, lowest) };
  });
}
