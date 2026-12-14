/** HOW FAR A COLUMN LINE REACHES, once its candidates are found (`./page-columns.ts`): twins in one white keep one line;
 *  a line is cut where content beside it crosses another line's place (the cut-off end stays a candidate); it goes on
 *  into a neighbouring slice whose content holds in one column.
 *  Decides: which candidate channels stay, their first and last slices, and how wide the white between the texts beside
 *  a channel is. NOT here: finding the channels, the corridors and slices, the width asked of that white
 *  (`./page-columns.ts`), the sides of a line (`./column-sides.ts`). */

import type { Obstacle } from "./column-sides";
import { spend, type Budget } from "./column-work";
import { SAME_ROW_PT } from "./rules";

/** Starting value to calibrate: a line of text this many times the page's median size is a heading. Welcome booklet p5
 *  (14/12/2026): its section headings at 1.5 times the body; a body line, bold or not, at 1. */
const HEADING_SIZE_RATIO = 1.2;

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

/** The white between the texts on either side of a channel, over its height: from the nearest text on its left to the
 *  nearest on its right (none on one side: no limit). Equal to the channel's width when text borders it on both edges;
 *  wider when a picture or a drawing does: the seam of two photos side by side, 4 pt once each loses its 2 pt (Le
 *  Centurion p6, the texts 74 pt apart; `31-Guide` p1, two logos touching, no text beside them). The half em of rule 3
 *  is asked of THIS white: a gap between two words is no gutter, the seam of two pictures is. Tried then dropped: the
 *  half em asked of the channel itself (07/12/2026), which closed both seams. */
export function textWhite(
  channel: Channel,
  texts: readonly Obstacle[],
  slices: readonly Slice[],
  budget: Budget,
): number {
  spend(budget, texts.length);
  const top = slices[channel.first]!.top;
  const bottom = slices[channel.last]!.bottom;
  let left = -Infinity;
  let right = Infinity;
  for (const text of texts) {
    if (text.yMax <= bottom || text.yMin >= top) continue;
    if (text.xMax <= channel.xFrom) left = Math.max(left, text.xMax);
    else if (text.xMin >= channel.xTo) right = Math.min(right, text.xMin);
  }
  return right - left;
}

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
  { emPt, budget }: { emPt: number; budget: Budget },
): Channel[] {
  // The lines beside a channel, once per channel; each test is charged what it really looks at.
  const besideOf = new Map(
    channels.map((channel) => [
      channel,
      channels.filter((other) => other.first <= channel.last && other.last >= channel.first),
    ]),
  );
  spend(budget, channels.length * channels.length);
  // A HEADING ALONE IN ITS SLICE NEVER EXTENDS A LINE: it heads the section the column stands in, above it, or the next
  // one, below it (welcome booklet p5, 14/12/2026: « Mission, vision et valeurs » and « Objectifs stratégiques » were
  // published in the column's left cell). One line, text only, set larger than the body.
  const isLoneHeading = (slice: Slice): boolean => {
    const inside = obstacles.filter((box) => box.yMax > slice.bottom && box.yMin < slice.top);
    const first = inside[0];
    return (
      first?.baseline !== undefined &&
      inside.every(
        (box) =>
          box.kind === "text" &&
          box.baseline !== undefined &&
          Math.abs(box.baseline - first.baseline!) <= SAME_ROW_PT &&
          (box.fontSize ?? 0) >= HEADING_SIZE_RATIO * emPt,
      )
    );
  };
  const holds = (channel: Channel, sliceIndex: number): boolean => {
    const slice = slices[sliceIndex];
    if (slice === undefined || slice.count === 0 || isLoneHeading(slice)) return false;
    const xs = besideOf.get(channel)!.map(xOf);
    spend(budget, obstacles.length * (1 + xs.length));
    return !obstacles.some(
      (box) => box.yMax > slice.bottom && box.yMin < slice.top && xs.some((x) => box.xMin < x && box.xMax > x),
    );
  };
  // First, a line ends where content beside it crosses the place of another line that does not reach that slice (the
  // owner, 04/12/2026, festival p7: a notice box over the middle line, a chevron in the margin facing it, made the left
  // line climb to the box, and the page two cells instead of four).
  const crossesAbsentLine = (channel: Channel, sliceIndex: number): boolean => {
    const slice = slices[sliceIndex]!;
    const absent = besideOf
      .get(channel)!
      .filter((other) => other !== channel && (sliceIndex < other.first || sliceIndex > other.last))
      .map(xOf);
    spend(budget, obstacles.length * (1 + absent.length));
    return obstacles.some(
      (box) => box.yMax > slice.bottom && box.yMin < slice.top && absent.some((x) => box.xMin < x && box.xMax > x),
    );
  };
  // The line is CUT there, not trimmed: what it does not take back by rule A stays a candidate of its own, never going
  // on, judged alone by rules 6 and 7 (`./column-sides.ts`): the festival p7 end « chevron | box » fails them, a
  // two-column section above a four-column one keeps its line (review, 04/12/2026). Tried then dropped: forbidding rule
  // A to a cut line, which left festival p5 and p7 cut under their photos (the photo row only came back by rule A).
  // Written limit: rule A may take back a slice rule B cut when the line that made B cut it is no longer beside the cut
  // line (three candidates in a rare layout).
  const cutOff: Channel[] = [];
  const reached = channels.map((channel) => {
    const out = { ...channel };
    while (out.first < out.last && crossesAbsentLine(channel, out.first)) out.first += 1;
    while (out.last > out.first && crossesAbsentLine(channel, out.last)) out.last -= 1;
    while (holds(channel, out.first - 1)) out.first -= 1;
    while (holds(channel, out.last + 1)) out.last += 1;
    if (out.first > channel.first) cutOff.push({ ...channel, last: out.first - 1 });
    if (out.last < channel.last) cutOff.push({ ...channel, first: out.last + 1 });
    return out;
  });
  return [...reached, ...cutOff];
}
