/** HOW FAR A COLUMN LINE REACHES, once its candidates are found (`./page-columns.ts`): twins in one white keep one line;
 *  a line ends where content beside it crosses another line's place; it goes on into a neighbouring slice whose content
 *  holds in one column.
 *  Decides: which candidate channels stay, and their first and last slices. NOT here: finding the channels, the corridors
 *  and slices (`./page-columns.ts`), the sides of a line (`./column-sides.ts`). */

import type { Obstacle } from "./column-sides";
import { spend, type Budget } from "./column-work";

/** What each slice (between corridor `i` and corridor `i + 1`) needs for rule 5, in O(1) per question: the smallest
 *  right edge and the largest left edge of its obstacles. */
export interface Slice {
  top: number;
  bottom: number;
  count: number;
  minXMax: number;
  maxXMin: number;
}

/** A run of neighbouring x intervals with the same run of slices: one candidate line. */
export interface Channel {
  xFrom: number;
  xTo: number;
  first: number;
  last: number;
}

const xOf = (channel: Channel): number => (channel.xFrom + channel.xTo) / 2;

/** Twins: two channels with nothing visible between them, over the height they share, are one white; the tallest stays. */
export function withoutTwins(
  channels: readonly Channel[],
  obstacles: readonly Obstacle[],
  slices: readonly Slice[],
  budget: Budget,
): Channel[] {
  const height = (channel: Channel): number => slices[channel.first]!.top - slices[channel.last]!.bottom;
  const kept: Channel[] = [];
  for (const channel of [...channels].sort((a, b) => height(b) - height(a) || a.xFrom - b.xFrom)) {
    spend(budget, kept.length * obstacles.length);
    const twin = kept.some((other) => {
      const top = Math.min(slices[other.first]!.top, slices[channel.first]!.top);
      const bottom = Math.max(slices[other.last]!.bottom, slices[channel.last]!.bottom);
      if (top <= bottom) return false;
      const from = Math.min(other.xTo, channel.xTo);
      const to = Math.max(other.xFrom, channel.xFrom);
      return !obstacles.some((box) => box.xMax > from && box.xMin < to && box.yMax > bottom && box.yMin < top);
    });
    if (!twin) kept.push(channel);
  }
  return kept;
}

/** A line goes on, up and down, into a neighbouring slice with content (the owner, 04/12/2026: « y a rien qui bloque
 *  les lignes de colonnes ») when nothing visible in that slice crosses this line or a line beside it: its content then
 *  holds in one column (a block under one column, beside the other's blank). A title over several columns crosses a
 *  line beside, and stops them all. Tried then dropped: going on as long as one side has content, which let the outer
 *  lines of the festival climb around its centred title. The lines beside are those of the candidates' own heights,
 *  before any reach: one pass, no chain. */
export function extended(
  channels: readonly Channel[],
  obstacles: readonly Obstacle[],
  slices: readonly Slice[],
  budget: Budget,
): Channel[] {
  const holds = (channel: Channel, sliceIndex: number): boolean => {
    const slice = slices[sliceIndex];
    if (slice === undefined || slice.count === 0) return false;
    spend(budget, obstacles.length);
    const xs = channels.filter((other) => other.first <= channel.last && other.last >= channel.first).map(xOf);
    return !obstacles.some(
      (box) => box.yMax > slice.bottom && box.yMin < slice.top && xs.some((x) => box.xMin < x && box.xMax > x),
    );
  };
  // First, a line ends where content beside it crosses the place of another line that does not reach that slice (the
  // owner, 04/12/2026, festival p7: a notice box over the middle line, a chevron in the margin facing it, made the left
  // line climb to the box, and the page two cells instead of four).
  const crossesAbsentLine = (channel: Channel, sliceIndex: number): boolean => {
    const slice = slices[sliceIndex]!;
    spend(budget, obstacles.length);
    const absent = channels
      .filter((other) => other !== channel && other.first <= channel.last && other.last >= channel.first)
      .filter((other) => sliceIndex < other.first || sliceIndex > other.last)
      .map(xOf);
    return obstacles.some(
      (box) => box.yMax > slice.bottom && box.yMin < slice.top && absent.some((x) => box.xMin < x && box.xMax > x),
    );
  };
  const trimmed = channels.map((channel) => {
    const out = { ...channel };
    while (out.first < out.last && crossesAbsentLine(channel, out.first)) out.first += 1;
    while (out.last > out.first && crossesAbsentLine(channel, out.last)) out.last -= 1;
    return out;
  });
  return trimmed.map((channel) => {
    const reach = { ...channel };
    while (holds(channel, reach.first - 1)) reach.first -= 1;
    while (holds(channel, reach.last + 1)) reach.last += 1;
    return reach;
  });
}
