/** THE SIDES OF A COLUMN LINE (rules 6 and 7 of `./page-columns.ts`): each side at least `MIN_SIDE_PT` wide, and holding
 *  two lines of text (distinct baselines) or an image, in the band up to the neighbouring line or the content's edge.
 *  Decides: which candidate lines keep their sides, what makes the content of a side, and which side holds only
 *  markers. NOT here: how the candidates are found, nor the big whites, judged on their own.
 *  A failing line goes one at a time, its neighbours then judged again; among the failing lines, the one with the
 *  NARROWEST white goes first: a false candidate is a narrow white (between bullets and their text), and the real
 *  gutter beside it must not go first (own review, 04/12/2026: by increasing x, a prose column next to a bulleted one
 *  kept the bullets' white and lost its gutter). Equal widths: increasing x.
 *
 *  A SIDE THAT HOLDS ONLY MARKERS IS NO COLUMN (the owner, 08/12/2026: a number stays with its entry). A catalogue of
 *  numbered entries: the numbers stood 24 pt left of their texts, in a side 40.1 pt wide, and were read as a column of
 *  their own, every number piled in one cell away from its entry. A side holds only markers when, over the line's
 *  height:
 *  (a) it holds no picture;
 *  (b) each of its lines of text (the boxes of one baseline, from the first to the last) is at most `MARKER_MAX_EM`
 *      wide: a geometry, never a list of words;
 *  (c) each of them stands on the baseline of a line of the text across the judged line;
 *  (d) they are fewer than `MARKER_MAX_SHARE` of the lines across, counted from the first marker to the last: one
 *      marker for an entry of several lines. One short text per line is a table's column or a form's labels, rows,
 *      and stays as it was. Tried then dropped: the share over every line across; a borderless invoice's five
 *      quantities, one per row, faced twelve lines (addresses above, totals below: 0.42) and lost their line.
 *  Chosen bias, written: markers between two columns whose baselines they both meet fail both lines; the narrowest
 *  white goes first, as above, so the markers join the nearer text.
 *  Considered then dropped, never coded: each marker nearer the text across than any text behind it; markers of unequal
 *  widths aligned on one edge stand at unequal distances, and the widest gap lost to a long line of the other column.
 *  Called by: `./page-columns.ts` (`withSides`); `./column-text-stop.ts` counts lines with `SAME_BASELINE_PT`. */

import { spend, type Budget } from "./column-work";

/** Starting values to calibrate (see `./page-columns.ts` for where each was seen):
 *   `MIN_SIDE_PT`       40  as `gutter.ts#MIN_COLUMN_PT`: a bullet (5 pt) is no column, the narrowest real one is 142
 *   `SAME_BASELINE_PT`   2  two sizes on one line are one line
 *   `MARKER_MAX_EM`      3  measured 08/12/2026 on one catalogue of 8 pages and a CV: the markers 0.6 em (one digit),
 *                           1.1 em (two), 1.7 em (three), a CV's years 2.8 em; the widest line of each of the 16
 *                           columns beside them, 20.6 to 21.5 em. Gap: 2.8 to 20.6. No narrow real column measured yet
 *   `MARKER_MAX_SHARE` 0.5  markers per line across, first marker to last: the catalogue's pages 0.10 to 0.22; rows 1
 *                           (an invoice's five quantities on five rows), the CV's years 0.83 (five years, six lines
 *                           of titles). Gap: 0.22 to 0.83 */
const MIN_SIDE_PT = 40;
export const SAME_BASELINE_PT = 2;
const MARKER_MAX_EM = 3;
const MARKER_MAX_SHARE = 0.5;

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
  if (!hasContent(inSpan, leftEdge, line.x) || !hasContent(inSpan, line.x, rightEdge)) return false;
  const left: Band = [leftEdge, line.x];
  const right: Band = [line.x, rightEdge];
  return !holdsOnlyMarkers(inSpan, left, right) && !holdsOnlyMarkers(inSpan, right, left);
}

type Band = readonly [from: number, to: number];

const isWithin = (box: Obstacle, [from, to]: Band): boolean => {
  const centre = (box.xMin + box.xMax) / 2;
  return centre > from && centre < to;
};

/** Whether the side `band` holds only markers of the text in `across` (the header's (a) to (d)). One sort, then one
 *  walk down the side's lines with a cursor in the baselines across. */
function holdsOnlyMarkers(boxes: readonly Obstacle[], band: Band, across: Band): boolean {
  const own: (Obstacle & { baseline: number })[] = [];
  const facing: number[] = [];
  for (const box of boxes) {
    const inBand = isWithin(box, band);
    if (inBand && box.kind === "image") return false;
    if (box.kind !== "text" || box.baseline === undefined) continue;
    if (inBand) own.push({ ...box, baseline: box.baseline });
    else if (isWithin(box, across)) facing.push(box.baseline);
  }
  own.sort((a, b) => a.baseline - b.baseline);
  facing.sort((a, b) => a - b);
  let markers = 0;
  let cursor = 0;
  for (let start = 0; start < own.length;) {
    // One line of the side: its boxes, each within `SAME_BASELINE_PT` of the one before.
    let end = start + 1;
    while (end < own.length && own[end]!.baseline - own[end - 1]!.baseline <= SAME_BASELINE_PT) end += 1;
    let xMin = Infinity;
    let xMax = -Infinity;
    let size = 0;
    for (const box of own.slice(start, end)) {
      xMin = Math.min(xMin, box.xMin);
      xMax = Math.max(xMax, box.xMax);
      size = Math.max(size, box.fontSize ?? 0);
    }
    // A size out of all proportion (1e300), finite, is left as it is. Chosen bias: its line then passes for a
    // marker, which can only take a column line away, never add one.
    if (xMax - xMin > MARKER_MAX_EM * size) return false;
    while (cursor < facing.length && facing[cursor]! < own[start]!.baseline - SAME_BASELINE_PT) cursor += 1;
    if (cursor >= facing.length || facing[cursor]! > own[end - 1]!.baseline + SAME_BASELINE_PT) return false;
    markers += 1;
    start = end;
  }
  if (markers === 0) return false;
  // The lines across from the first marker to the last: the lines above and below them say nothing of the entries.
  const from = own[0]!.baseline - SAME_BASELINE_PT;
  const to = own[own.length - 1]!.baseline + SAME_BASELINE_PT;
  return markers < MARKER_MAX_SHARE * countLines(facing.filter((baseline) => baseline >= from && baseline <= to));
}

/** The distinct lines among sorted baselines. */
function countLines(sorted: readonly number[]): number {
  let distinct = 0;
  let last = -Infinity;
  for (const baseline of sorted) {
    if (baseline - last > SAME_BASELINE_PT) distinct += 1;
    last = baseline;
  }
  return distinct;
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
  return countLines(baselines) >= 2;
}
