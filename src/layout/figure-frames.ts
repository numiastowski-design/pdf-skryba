/**
 * The CLOSED FRAMES of a page: rectangles drawn as four straight strokes, as Word draws a chart's area around its title,
 * plot and legend. `./vector-figures.ts` stops a figure at the frames its ink touches (09/12/2026): the labels the label
 * rule chains beyond them (a table of short texts above a chart, its heading, 05 p6 and 17 p6) stay page text.
 *
 * Found on 05 p6, 06 p31, p89 (two frames, one per chart) and 55 p18, sides 0.0 to 0.5 pt from meeting. A frame drawn as
 * one filled or stroked path is not read here (none seen around a chart). Pure: marks in, boxes out.
 */

/** A painted mark as the frames read it (structurally a `./vector-figures.ts#FigureMark`, declared here so the two files
 *  import nothing from each other). */
interface FrameMark {
  kind: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  line?: { x1: number; y1: number; x2: number; y2: number };
}
interface Box {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** Two sides this close meet. Starting value to calibrate: 0.0 to 0.5 pt measured. */
const MEET_PT = 2;
/** A side at least this long: below it, a tick or a dash. Starting value to calibrate: chart frames of 180 pt and more. */
const MIN_SIDE_PT = 40;
/** Bound against a hostile page: past this many long sides, no frame is looked for. */
const MAX_SIDES = 400;

interface Side {
  at: number;
  from: number;
  to: number;
}

const close = (a: number, b: number): boolean => Math.abs(a - b) <= MEET_PT;

/** The straight long strokes of one orientation: `at` the constant coordinate, `from`..`to` the extent. */
function sidesOf(marks: readonly FrameMark[], vertical: boolean): Side[] {
  const sides: Side[] = [];
  for (const mark of marks) {
    const line = mark.line;
    if (mark.kind !== "stroke" || line === undefined) continue;
    const isVertical = close(line.x1, line.x2) && !close(line.y1, line.y2);
    const isHorizontal = close(line.y1, line.y2) && !close(line.x1, line.x2);
    if (vertical ? !isVertical : !isHorizontal) continue;
    const [from, to] = vertical ? [mark.yMin, mark.yMax] : [mark.xMin, mark.xMax];
    if (to - from >= MIN_SIDE_PT)
      sides.push({ at: vertical ? (line.x1 + line.x2) / 2 : (line.y1 + line.y2) / 2, from, to });
  }
  return sides;
}

/** Every rectangle closed by four strokes: two verticals of the same extent, a horizontal joining their tops and one
 *  joining their bottoms. */
export function closedFrames(marks: readonly FrameMark[]): Box[] {
  const verticals = sidesOf(marks, true);
  const horizontals = sidesOf(marks, false);
  if (verticals.length + horizontals.length > MAX_SIDES) return [];
  const joins = (y: number, left: number, right: number): boolean =>
    horizontals.some((side) => close(side.at, y) && close(side.from, left) && close(side.to, right));
  const frames: Box[] = [];
  for (const left of verticals)
    for (const right of verticals) {
      if (right.at - left.at < MIN_SIDE_PT || !close(left.from, right.from) || !close(left.to, right.to)) continue;
      if (!joins(left.to, left.at, right.at) || !joins(left.from, left.at, right.at)) continue;
      const frame = { xMin: left.at, xMax: right.at, yMin: left.from, yMax: left.to };
      if (
        !frames.some(
          (known) =>
            close(known.xMin, frame.xMin) &&
            close(known.yMin, frame.yMin) &&
            close(known.xMax, frame.xMax) &&
            close(known.yMax, frame.yMax),
        )
      )
        frames.push(frame);
    }
  return frames;
}
