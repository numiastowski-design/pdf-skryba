/** THE SIDES OF A COLUMN LINE (rules 6 and 7 of `./page-columns.ts`): each side at least `MIN_SIDE_PT` wide, and holding
 *  two lines of text (distinct baselines) or an image, in the band up to the neighbouring line or the content's edge.
 *  Decides: which candidate lines keep their sides. NOT here: how the candidates are found (`./page-columns.ts`).
 *  Bias, chosen and written: a failing line goes one at a time, the first by increasing x; its neighbours are then judged
 *  again. The result can depend on that order (lines at 100, 120 and 300: the 100 goes, the 120 may stay). */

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

export interface Budget {
  left: number;
}

interface Line {
  x: number;
  top: number;
  bottom: number;
}

/** Rules 6 and 7, repeated until stable. `spend` charges the work and throws past the page's bound. */
export function withSides<T extends Line>(
  lines: readonly T[],
  obstacles: readonly Obstacle[],
  budget: Budget,
  spend: (budget: Budget, units: number) => void,
): T[] {
  let current = [...lines];
  for (;;) {
    spend(budget, current.length * (current.length + obstacles.length));
    const failing = current.find((line) => !hasSides(line, current, obstacles));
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
function hasContent(boxes: readonly Obstacle[], from: number, to: number): boolean {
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
