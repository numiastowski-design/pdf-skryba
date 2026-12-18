/**
 * The CLOSED FRAMES of a page: rectangles drawn as four straight strokes, as Word draws a chart's area around its title,
 * plot and legend. `./vector-figures.ts` stops a figure at the frames its ink touches (09/12/2026): the labels the label
 * rule chains beyond them (a table of short texts above a chart, its heading, 05 p6 and 17 p6) stay page text.
 *
 * Found on 05 p6, 06 p31, p89 (two frames, one per chart) and 55 p18, sides 0.0 to 0.5 pt from meeting. A frame drawn as
 * one filled or stroked path is not read here (none seen around a chart). A frame holds a chart only with a chart's ink
 * in it (`holdsChartInk`): a framed table with shaded cells holds none (05a p1). Pure: marks in, boxes out.
 */
import { computeMaximum, computeMinimum } from "../util";
import { barFactsOf, barFamilyOf } from "./families";

/** A painted mark as the frames read it (structurally a `./vector-figures.ts#FigureMark`, declared here so the two files
 *  import nothing from each other). */
interface FrameMark {
  kind: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  line?: { x1: number; y1: number; x2: number; y2: number };
  shapes?: readonly (readonly { x: number; y: number }[])[];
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
      // The frame spans its four sides: two frames side by side whose bottoms lie 0.65 pt apart share a side within
      // MEET_PT, and a frame read from its neighbour's side, its bottom taken from that side, left its own bottom side
      // outside the figure (06 p63, 15/12/2026).
      const frame = {
        xMin: left.at,
        xMax: right.at,
        yMin: Math.min(left.from, right.from),
        yMax: Math.max(left.to, right.to),
      };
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

/** A stroke slanting more than this on both axes is oblique. */
const OBLIQUE_PT = 0.5;
/** A filled shape at most this many times the text's size high is a cell, taller is a bar. Starting value to calibrate:
 *  table cells of 1.2 to 2 em, chart bars of 1.2 em (horizontal) to 20 em (vertical). */
export const CELL_HEIGHT_EM = 3;

const inside = (inner: Box, outer: Box): boolean =>
  inner.xMin >= outer.xMin && inner.xMax <= outer.xMax && inner.yMin >= outer.yMin && inner.yMax <= outer.yMax;

/** The boxes of a fill's subpaths (Word paints a row of cells in one fill), or its own box when it has none. */
function subpathBoxes(mark: FrameMark): Box[] {
  const shapes = mark.shapes?.filter((shape) => shape.length > 0) ?? [];
  if (shapes.length === 0) return [{ xMin: mark.xMin, xMax: mark.xMax, yMin: mark.yMin, yMax: mark.yMax }];
  return shapes.map((shape) => ({
    xMin: computeMinimum(shape, (point) => point.x),
    xMax: computeMaximum(shape, (point) => point.x),
    yMin: computeMinimum(shape, (point) => point.y),
    yMax: computeMaximum(shape, (point) => point.y),
  }));
}

/** The lines of a table the page's detector built (the fields of `layout/geometry.ts#TableGrid`). */
export interface CellGrid {
  colBoundaries: readonly number[];
  rowBoundaries: readonly number[];
}

/** The centre of a text run of the page, where a shaded cell holds it. */
export interface TextCentre {
  x: number;
  y: number;
}

/** A fill's edge this close to a table line lies on it. Starting value to calibrate: the shaded header cell of
 *  dgf-0ae56b31d68a p4 lies 0.5 pt inside its lines. */
const ON_LINE_PT = 1;
/** Whether a line stands within `reach` of the value. The detector sorts its lines (columns rising, rows falling,
 *  `layout/geometry.ts`): a binary search in either order, so a page's fills each cost the logarithm of its lines. */
function onLine(value: number, lines: readonly number[], reach: number): boolean {
  const rising = lines.length < 2 || lines[0]! <= lines.at(-1)!;
  let low = 0;
  let high = lines.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const line = lines[middle]!;
    if (Math.abs(line - value) <= reach) return true;
    if (line < value === rising) low = middle + 1;
    else high = middle - 1;
  }
  return false;
}
/** The thickness at most of a RULE drawn as a filled rectangle: the table detector's own bound
 *  (`tables/detect/vector-grid.ts#MAX_SEPARATOR_THICKNESS`, rules 0.1 to 0.5 pt, fills 6.5 pt and more), copied. */
const RULE_THICKNESS_PT = 2;

const holdsText = (fill: Box, texts: readonly TextCentre[]): boolean =>
  texts.some((text) => text.x >= fill.xMin && text.x <= fill.xMax && text.y >= fill.yMin && text.y <= fill.yMax);

/** How far a RULE may lie off its table's line: the detector draws one line through the rules of every row, so the rules
 *  of one row lie off it. Starting value to calibrate: 1.00 and 1.19 pt on 55-PA p31 (18/12/2026), whose table came out
 *  as a picture once the hidden zeros of its black cells were read as hidden. */
const RULE_OFF_LINE_PT = 2;

/** A fill whose four edges lie on the lines of one detected table is the TABLE'S OWN INK, however tall, when it is a
 *  rule drawn as a fill (at most `RULE_THICKNESS_PT` across) or a SHADED CELL that holds a text (11/12/2026: a grey
 *  header cell of two lines, 27.7 pt for a text of 7.6 pt, and the 0.7 pt borders around it read as bars, and the table
 *  and its title were published as a picture, dgf-0ae56b31d68a p4 and dgf-b5189db8e606 p6, since 4.10.0). The text is
 *  needed for a wide fill because the detector lets the sides of filled rectangles vote table lines: a chart's bars can
 *  make a « table » whose lines frame each bar, and a bar holds no text (review of 11/12/2026). Not seen, would read as
 *  the table's: a bar with its value printed inside, or a bar 2 pt wide or less, on such a « table ». */
function isTableInk(fill: Box, grids: readonly CellGrid[], texts: readonly TextCentre[]): boolean {
  const isRule = Math.min(fill.xMax - fill.xMin, fill.yMax - fill.yMin) <= RULE_THICKNESS_PT;
  const reach = isRule ? RULE_OFF_LINE_PT : ON_LINE_PT;
  const isOnLines = grids.some(
    (grid) =>
      onLine(fill.xMin, grid.colBoundaries, reach) &&
      onLine(fill.xMax, grid.colBoundaries, reach) &&
      onLine(fill.yMin, grid.rowBoundaries, reach) &&
      onLine(fill.yMax, grid.rowBoundaries, reach),
  );
  return isOnLines && (isRule || holdsText(fill, texts));
}

/** The verdict of the families of bars on each fill, per set of text centres: `chartInkOver` asks about the same fills
 *  for every box and text size of a page. */
const barVerdicts = new WeakMap<readonly TextCentre[], WeakMap<FrameMark, boolean>>();
/** Is this mark a fill a family of bars holds (`./families/bars-on-an-axis.ts`), against the page's text centres? */
export function isBars(mark: FrameMark, texts: readonly TextCentre[]): boolean {
  if (mark.kind !== "fill") return false;
  const known = barVerdicts.get(texts) ?? new WeakMap<FrameMark, boolean>();
  barVerdicts.set(texts, known);
  let verdict = known.get(mark);
  if (verdict === undefined) {
    verdict = barFamilyOf(barFactsOf(mark, texts)) !== undefined;
    known.set(mark, verdict);
  }
  return verdict;
}

/** Does the box hold a chart's ink: an oblique stroke (a line chart), a filled shape taller than a cell of text of
 *  this size (a bar), or a fill a family of bars holds (`./families/bars-on-an-axis.ts`, 16/12/2026: bars laid down, as
 *  low as cells)? Gridlines and shaded cells alone make a table, not a chart. `grids`: the page's detected tables.
 *  `lostTexts`: text written in the colour of the fill under it (`./pdf-vector-figures.ts`): such a fill is a blacked-out
 *  cell, never a bar (55-PA p31, 18/12/2026: its black cells, 20.8 pt high for a text of 6.5 pt). */
export function holdsChartInk(
  box: Box,
  marks: readonly FrameMark[],
  textSize: number,
  grids: readonly CellGrid[] = [],
  texts: readonly TextCentre[] = [],
  lostTexts: readonly TextCentre[] = [],
): boolean {
  return marks.some((mark) => {
    if (mark.kind === "stroke")
      return (
        mark.line !== undefined &&
        Math.abs(mark.line.x2 - mark.line.x1) > OBLIQUE_PT &&
        Math.abs(mark.line.y2 - mark.line.y1) > OBLIQUE_PT &&
        inside(mark, box)
      );
    if (mark.kind !== "fill") return false;
    const isTall = subpathBoxes(mark).some(
      (fill) =>
        fill.yMax - fill.yMin > CELL_HEIGHT_EM * textSize &&
        inside(fill, box) &&
        !isTableInk(fill, grids, texts) &&
        !holdsText(fill, lostTexts),
    );
    return isTall || (inside(mark, box) && isBars(mark, texts));
  });
}

/** `holdsChartInk` over fixed marks, asked once per box and text size: a page's runs share few sizes, and each answer
 *  reads every mark (review of 10/12/2026: thousands of runs each read thousands of marks). */
export function chartInkOver(
  marks: readonly FrameMark[],
  grids: readonly CellGrid[] = [],
  texts: readonly TextCentre[] = [],
  lostTexts: readonly TextCentre[] = [],
): (box: Box, textSize: number) => boolean {
  const answers = new Map<Box, Map<number, boolean>>();
  return (box, textSize) => {
    const bySize = answers.get(box) ?? new Map<number, boolean>();
    answers.set(box, bySize);
    const known = bySize.get(textSize);
    if (known !== undefined) return known;
    const answer = holdsChartInk(box, marks, textSize, grids, texts, lostTexts);
    bySize.set(textSize, answer);
    return answer;
  };
}
