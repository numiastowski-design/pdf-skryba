/** BIG WHITES: a vertical white wider than the word spaces, over at least three lines, with a column of text (or an
 *  image) on each side. It starts and stops where something crosses it, not on a full-width white (owner's idea,
 *  06/12/2026; the maximal white rectangles of Breuel 2002). The page search (`./page-columns.ts`) only opens and closes a
 *  line on a white across the WHOLE page: a sidebar running down the page crosses every such white, so the columns of the
 *  article beside it were never found (newspaper `sd-2479793` p1: four columns read as one, line by line).
 *  Decides: which whites are columns, and how far each runs. NOT here: the full-width whites (the corridors, given by the
 *  caller, which cut a big white as they cut a column line), which line wins when both searches find one gutter (the
 *  caller).
 *  Tried then dropped: searching each cell of the page's columns again as a page (recursive XY cut, Nagy and Seth 1984):
 *  under the newspaper's subtitle the white is thinner than a corridor, and the article's left column runs from top to
 *  bottom while its right gutter moves under the photo's caption, so no full-width white of the cell cuts it either.
 *  PURE: no I/O, no clock, no randomness. */

import { computeMaximum, computeMinimum } from "../util/extent";
import type { Obstacle } from "./column-sides";
import { OutOfWork, spend, type Budget } from "./column-work";
import type { ColumnBox, Corridor } from "./page-columns";

/** Starting values to calibrate, seen on the newspaper p1, the welcome booklet p5 and p13, `11-pmogo` p6 and the
 *  composition 18 (06/12/2026):
 *   `MIN_WIDTH_EM`   0.5  the newspaper's narrowest gutter is 5 pt beside a 9 pt body (0.55 em); the widest false
 *                         white, two runs drawn end to end, 3.35 pt (0.28 em, `01-use` p69); the page search's floor too
 *   `MIN_LINES`        3  a white over fewer lines, and a side with fewer, is no column
 *   `LEADING`        1.2  one line's height, in sizes
 *   `SIDE_REACH_EM`    2  the content of a side stands this close to the white
 *   `MIN_SIDE_PT`     40  as `./column-sides.ts`: a bullet (5 pt) is no column
 *   `ALIGNED_PT`       1  the lines right of a column start together: a river of justified spaces starts its words
 *                         anywhere (the booklet p13's list), a column's left edge does not
 *   `MAX_LINE_GAP_EM`  2  the median gap between a side's baselines: the newspaper's body 1.05 em, a form's rows
 *                         (`49` p4) and a contents list's entries (`47` p3) over 2.5
 *   `MAX_OPEN`      1000  whites followed at once across the sweep: past it, the page has no big white. With one white
 *                         per height, real pages follow about 30 and a crafted one about 50: the work budget bounds
 *                         the cost, this cap only stops a page whose whites all differ in height */
export const MIN_WIDTH_EM = 0.5;
const MIN_LINES = 3;
const LEADING = 1.2;
const SIDE_REACH_EM = 2;
const MIN_SIDE_PT = 40;
const ALIGNED_PT = 1;
const MAX_OPEN = 1_000;
const MAX_LINE_GAP_EM = 2;
/** How close a box must stand to a white's end to be what ends it. */
const EDGE_PT = 0.01;

/** A big white found: its line in the middle, its height and its width. */
export interface WhiteLine {
  x: number;
  top: number;
  bottom: number;
  width: number;
}

interface Rect {
  xFrom: number;
  xTo: number;
  top: number;
  bottom: number;
}

/** The free vertical stretches between the boxes crossing an interval, top to bottom, within the page. */
function freeStretches(crossing: readonly Obstacle[], page: ColumnBox): Corridor[] {
  const sorted = [...crossing].sort((a, b) => b.yMax - a.yMax);
  const stretches: Corridor[] = [];
  let top = page.yMax;
  for (const box of sorted) {
    if (box.yMax < top) stretches.push({ top, bottom: box.yMax });
    top = Math.min(top, box.yMin);
  }
  if (top > page.yMin) stretches.push({ top, bottom: page.yMin });
  return stretches;
}

/** Every white at least `height` tall, swept left to right over the edges of the boxes: a white goes on while some
 *  stretch of the next interval keeps it that tall, narrowed to their common height. */
function whiteRects(obstacles: readonly Obstacle[], page: ColumnBox, height: number, budget: Budget): Rect[] {
  const edges = [...new Set(obstacles.flatMap((box) => [box.xMin, box.xMax]))]
    .filter((x) => x >= page.xMin && x <= page.xMax)
    .sort((a, b) => a - b);
  const byStart = [...obstacles].sort((a, b) => a.xMin - b.xMin);
  let active: Obstacle[] = [];
  let next = 0;
  let open: Rect[] = [];
  const done: Rect[] = [];
  for (let index = 0; index + 1 < edges.length; index += 1) {
    const a = edges[index]!;
    const b = edges[index + 1]!;
    while (next < byStart.length && byStart[next]!.xMin <= a) active.push(byStart[next++]!);
    spend(budget, 2 * active.length + open.length);
    active = active.filter((box) => box.xMax > a);
    const tall = freeStretches(
      active.filter((box) => box.xMin <= a && box.xMax >= b),
      page,
    ).filter((stretch) => stretch.top - stretch.bottom >= height);
    // Every open white is compared with every tall stretch: that is the work (review of 06/12/2026: it was not charged).
    spend(budget, open.length * tall.length);
    // ONE white per height, the widest: two whites of the same top and bottom differ only by their left edge, and the
    // wider holds the narrower (07/12/2026). Keyed by their left edge too, every white already held was reopened at
    // every box edge of the page, whatever its height. Two effects, both gone:
    // - the copies piled up: 1 005 at once on the newspaper `sd-2479793` p3, past `MAX_OPEN`, and the page lost every
    //   big white (p3 two gutters, p4 all its columns);
    // - a copy was judged from a foreign edge: beside a CV's years (28.4 pt wide), the copy reopened at the end of a
    //   word 56 pt lower measured the side as 41.2 pt, past `MIN_SIDE_PT`, and made the years a column.
    const kept = new Map<string, Rect>();
    const keep = (white: Rect): void => {
      const key = `${String(white.top)}|${String(white.bottom)}`;
      const held = kept.get(key);
      if (held === undefined || white.xFrom < held.xFrom) kept.set(key, white);
    };
    for (const rect of open) {
      // A white kept at its full height goes on; one that only goes on narrower (or not at all) ends here.
      let goesOn = false;
      for (const stretch of tall) {
        const top = Math.min(rect.top, stretch.top);
        const bottom = Math.max(rect.bottom, stretch.bottom);
        if (top - bottom < height) continue;
        if (top === rect.top && bottom === rect.bottom) goesOn = true;
        keep({ xFrom: rect.xFrom, xTo: b, top, bottom });
      }
      if (!goesOn) done.push(rect);
    }
    for (const stretch of tall) keep({ xFrom: a, xTo: b, ...stretch });
    open = [...kept.values()];
    if (open.length > MAX_OPEN) return [];
  }
  return [...done, ...open];
}

/** The pieces of a white between the corridors that cross it: a full-width white ends a column (owner, 06/12/2026). */
function cutByCorridors(rect: Rect, corridors: readonly Corridor[]): Rect[] {
  let pieces = [rect];
  for (const corridor of corridors) {
    pieces = pieces.flatMap((piece) => {
      if (corridor.bottom >= piece.top || corridor.top <= piece.bottom) return [piece];
      return [
        { ...piece, bottom: Math.max(piece.bottom, corridor.top) },
        { ...piece, top: Math.min(piece.top, corridor.bottom) },
      ].filter((part) => part.top > part.bottom);
    });
  }
  return pieces;
}

/** The line a box stands on: its baseline to the point, so that two segments of one line a hair apart are one line, for
 *  the count of a side's lines and for the gaps between them alike. Tried then dropped: the raw baselines for the gaps,
 *  where two segments 0.01 pt apart added a gap of 0.01 to the median and let a form's rows pass for a column. */
const lineOf = (box: Obstacle): number => Math.round(box.baseline ?? box.yMin);

/** How many lines a side holds: its distinct baselines, a tall block (a table) counting as a whole column, and so does a
 *  picture with a column of text beyond it (`hasTextBeyond`: the newspaper `sd-2479793` p1, its photo between two columns).
 *  A picture with nothing beyond does not: a logo at a text's edge is « picture | text », no column (booklet p9: the Jira
 *  and Swile logos, 06/12/2026). */
const linesOf = (side: readonly Obstacle[], height: number, hasTextBeyond: boolean): number =>
  side.some((box) => (box.kind === "other" && box.yMax - box.yMin >= height) || (hasTextBeyond && box.kind === "image"))
    ? MIN_LINES
    : new Set(side.filter((box) => box.kind === "text").map(lineOf)).size;

/** The white as a column line, trimmed to the content beside it, or `undefined` when a side is too thin, too short, or
 *  (on the right) does not start together. */
function asLine(rect: Rect, obstacles: readonly Obstacle[], emPt: number, height: number): WhiteLine | undefined {
  const reach = SIDE_REACH_EM * emPt;
  const beside = obstacles.filter((box) => box.kind !== "other" || box.yMax - box.yMin >= height);
  const across = (box: Obstacle): boolean => box.yMax > rect.bottom && box.yMin < rect.top;
  const left = beside.filter((box) => across(box) && box.xMax <= rect.xFrom && box.xMax >= rect.xFrom - reach);
  const right = beside.filter((box) => across(box) && box.xMin >= rect.xTo && box.xMin <= rect.xTo + reach);
  const leftPictures = left.filter((box) => box.kind === "image");
  const rightPictures = right.filter((box) => box.kind === "image");
  // The pictures' outer edges once, not per box (review of 06/12/2026).
  const leftPicturesEdge = computeMinimum(leftPictures, (pic) => pic.xMin);
  const rightPicturesEdge = computeMaximum(rightPictures, (pic) => pic.xMax);
  const textBeyondLeft =
    leftPictures.length > 0 && beside.some((box) => across(box) && box.kind === "text" && box.xMax <= leftPicturesEdge);
  const textBeyondRight =
    rightPictures.length > 0 &&
    beside.some((box) => across(box) && box.kind === "text" && box.xMin >= rightPicturesEdge);
  if (linesOf(left, height, textBeyondLeft) < MIN_LINES || linesOf(right, height, textBeyondRight) < MIN_LINES)
    return undefined;
  const block = (side: readonly Obstacle[]): boolean => side.some((box) => box.kind !== "text");
  // A column's lines follow one another; a form's rows or a contents list's entries stand far apart (`49` p4, `47` p3).
  const dense = (side: readonly Obstacle[]): boolean => {
    const baselines = [...new Set(side.map(lineOf))].sort((a, b) => b - a);
    const gaps = baselines
      .slice(1)
      .map((baseline, index) => baselines[index]! - baseline)
      .sort((a, b) => a - b);
    return gaps.length > 0 && gaps[gaps.length >> 1]! <= MAX_LINE_GAP_EM * emPt;
  };
  if ((!block(left) && !dense(left)) || (!block(right) && !dense(right))) return undefined;
  if (!block(left) && Math.max(...left.map((box) => rect.xFrom - box.xMin)) < MIN_SIDE_PT) return undefined;
  if (!block(right) && Math.max(...right.map((box) => box.xMax - rect.xTo)) < MIN_SIDE_PT) return undefined;
  if (!block(right)) {
    const first = Math.min(...right.map((box) => box.xMin));
    if (right.filter((box) => box.xMin - first <= ALIGNED_PT).length < MIN_LINES) return undefined;
  }
  // The extent of the columns: their lines beside the gutter; at the foot, every line of the left column, a short last
  // line too (it ends far from the gutter, past the reach: `sd-5832532` p3, « their System Administrator. »). Not at the
  // top: a line over the left column is not in it (`sd-2479793` p1: « Numéro 1 Mars 2009 » over the sidebar).
  const leftEdge = Math.min(...left.map((box) => box.xMin));
  const leftColumn = beside.filter(
    (box) => across(box) && box.kind === "text" && box.xMax <= rect.xFrom && box.xMin >= leftEdge - emPt,
  );
  const top = Math.min(rect.top, Math.max(...[...left, ...right].map((box) => box.yMax)));
  const bottom = Math.max(rect.bottom, Math.min(...[...left, ...leftColumn, ...right].map((box) => box.yMin)));
  // Rule 4 of `./page-columns.ts` kept: a white stopped by a picture or a drawn element (a figure over the gutter, a
  // rule across it) is no column; only a line of text (a title, a caption) or the page's edge may end it. What stops
  // the white touches its end; a white cut by a corridor or by the page's edge has nothing there. A stop counts only
  // where the columns reach it: a line's height of white between their last line and a photo under them is a
  // horizontal that ends the columns first (the owner, 06/12/2026, `sd-5832532` p3: the iPad under the left columns).
  const over = (box: Obstacle): boolean => box.xMin < rect.xTo && box.xMax > rect.xFrom;
  const line = LEADING * emPt;
  const stops = obstacles.filter(
    (box) =>
      over(box) &&
      ((Math.abs(box.yMin - rect.top) <= EDGE_PT && box.yMin - top < line) ||
        (Math.abs(box.yMax - rect.bottom) <= EDGE_PT && bottom - box.yMax < line)),
  );
  if (stops.some((box) => box.kind !== "text")) return undefined;
  return { x: (rect.xFrom + rect.xTo) / 2, width: rect.xTo - rect.xFrom, top, bottom };
}

/** The big whites of a page that are columns, the tallest first kept when two touch. */
export function whiteColumns(
  obstacles: readonly Obstacle[],
  corridors: readonly Corridor[],
  page: ColumnBox,
  emPt: number,
  budget: Budget,
): WhiteLine[] {
  if (!(emPt > 0)) return [];
  const height = MIN_LINES * LEADING * emPt;
  const found: WhiteLine[] = [];
  for (const rect of whiteRects(obstacles, page, height, budget)) {
    if (rect.xTo - rect.xFrom < MIN_WIDTH_EM * emPt) continue;
    for (const piece of cutByCorridors(rect, corridors)) {
      if (piece.top - piece.bottom < height) continue;
      spend(budget, obstacles.length);
      const line = asLine(piece, obstacles, emPt, height);
      if (line !== undefined) found.push(line);
    }
  }
  found.sort((a, b) => b.top - b.bottom - (a.top - a.bottom) || a.x - b.x);
  const kept: WhiteLine[] = [];
  for (const line of found) {
    const touches = (other: WhiteLine): boolean =>
      Math.abs(other.x - line.x) <= (other.width + line.width) / 2 + ALIGNED_PT &&
      other.bottom < line.top &&
      line.bottom < other.top;
    if (!kept.some(touches)) kept.push(line);
  }
  return kept;
}

/** The big whites on what is left of the page's work bound: past it there are none, nothing is left, and the page
 *  search's lines stand. Tried then dropped: a bound of their own, as large; a page could spend twice its bound, and
 *  the work it reported counted the search alone (performance review, 08/12/2026). */
export function boundedWhiteColumns(
  obstacles: readonly Obstacle[],
  corridors: readonly Corridor[],
  page: ColumnBox,
  emPt: number,
  budget: Budget,
): WhiteLine[] {
  try {
    return whiteColumns(obstacles, corridors, page, emPt, budget);
  } catch (error) {
    if (!(error instanceof OutOfWork)) throw error;
    budget.left = 0;
    return [];
  }
}

/** A column line: its x, top and bottom. */
interface ColumnLine {
  x: number;
  top: number;
  bottom: number;
}

/** The page search's lines with the big whites: a white where no line stands is added; a white that covers every line
 *  meeting it at its x (within `emPt`), and is taller than each, replaces them — the page search breaks a gutter where
 *  something narrow crosses it (`sd-5832532` p3: 783-682 and 673-426 for one gutter, the line between them read alone;
 *  the owner, 06/12/2026); a white that meets a line it does not cover is dropped, the line stands. Sorted by x. */
export function withWhites(columns: readonly ColumnLine[], whites: readonly WhiteLine[], emPt: number): ColumnLine[] {
  let lines = [...columns];
  for (const white of whites) {
    const meets = lines.filter(
      (line) =>
        line.bottom < white.top && white.bottom < line.top && Math.abs(line.x - white.x) <= emPt + white.width / 2,
    );
    const covers = meets.every(
      (line) =>
        line.top <= white.top + emPt &&
        line.bottom >= white.bottom - emPt &&
        line.top - line.bottom < white.top - white.bottom,
    );
    if (!covers) continue;
    lines = [...lines.filter((line) => !meets.includes(line)), { x: white.x, top: white.top, bottom: white.bottom }];
  }
  return lines.sort((a, b) => a.x - b.x);
}
