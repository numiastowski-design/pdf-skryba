/** THE SIDES OF A COLUMN LINE (rules 6 and 7 of `./page-columns.ts`): each side at least `MIN_SIDE_PT` wide, and holding
 *  two lines of text (distinct baselines) or an image, in the band up to the neighbouring line or the content's edge.
 *  Decides: which candidate lines keep their sides, and what makes the content of a side (asked by
 *  `./column-text-stop.ts` too). NOT here: how the candidates are found (`./page-columns.ts`).
 *  A failing line goes one at a time, its neighbours then judged again; among the failing lines, the one with the
 *  NARROWEST white goes first: a false candidate is a narrow white (between bullets and their text), and the real
 *  gutter beside it must not go first (own review, 04/12/2026: by increasing x, a prose column next to a bulleted one
 *  kept the bullets' white and lost its gutter). Equal widths: increasing x. */

import { spend, type Budget } from "./column-work";

/** Starting values to calibrate (see `./page-columns.ts` for where each was seen):
 *   `MIN_SIDE_PT`       40  as `gutter.ts#MIN_COLUMN_PT`: a bullet (5 pt) is no column, the narrowest real one is 142
 *   `SAME_BASELINE_PT`   2  two sizes on one line are one line */
const MIN_SIDE_PT = 40;
const SAME_BASELINE_PT = 2;

/** A box the column rules see: text (with its baseline and size), an image, or any other visible element. */
export interface Obstacle {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  kind: "text" | "image" | "other";
  baseline?: number;
  fontSize?: number;
}

interface Line {
  x: number;
  top: number;
  bottom: number;
  /** The width of the white the line stands in. */
  width: number;
}

/** Rules 6 and 7, repeated until stable; the work is charged to the page's budget. */
export function withSides<T extends Line>(lines: readonly T[], obstacles: readonly Obstacle[], budget: Budget): T[] {
  let current = [...lines];
  for (;;) {
    spend(budget, current.length * (current.length + obstacles.length));
    let failing: T | undefined;
    for (const line of current) {
      if (hasSides(line, current, obstacles)) continue;
      if (failing === undefined || line.width < failing.width) failing = line;
    }
    if (failing === undefined) return current;
    current = current.filter((line) => line !== failing);
  }
}

/** By loops, never `Math.min(...array)`: a spread of a huge array overflows the argument limit. */
function hasSides(line: Line, lines: readonly Line[], obstacles: readonly Obstacle[]): boolean {
  const inSpan = obstacles.filter((box) => box.yMax > line.bottom && box.yMin < line.top);
  let leftEdge = Infinity;
  let rightEdge = -Infinity;
  for (const box of inSpan) {
    leftEdge = Math.min(leftEdge, box.xMin);
    rightEdge = Math.max(rightEdge, box.xMax);
  }
  for (const other of lines) {
    if (other === line || other.top <= line.bottom || other.bottom >= line.top) continue;
    if (other.x < line.x) leftEdge = Math.max(leftEdge, other.x);
    if (other.x > line.x) rightEdge = Math.min(rightEdge, other.x);
  }
  if (line.x - leftEdge < MIN_SIDE_PT || rightEdge - line.x < MIN_SIDE_PT) return false;
  return hasContent(inSpan, leftEdge, line.x) && hasContent(inSpan, line.x, rightEdge);
}

/** Two lines of text (distinct baselines) or an image, whose centre lies in the band. */
export function hasContent(boxes: readonly Obstacle[], from: number, to: number): boolean {
  const baselines: number[] = [];
  for (const box of boxes) {
    const centre = (box.xMin + box.xMax) / 2;
    if (centre <= from || centre >= to) continue;
    if (box.kind === "image") return true;
    if (box.kind === "text" && box.baseline !== undefined) baselines.push(box.baseline);
  }
  baselines.sort((a, b) => a - b);
  let distinct = 0;
  let last = -Infinity;
  for (const baseline of baselines) {
    if (baseline - last > SAME_BASELINE_PT) distinct += 1;
    last = baseline;
  }
  return distinct >= 2;
}
