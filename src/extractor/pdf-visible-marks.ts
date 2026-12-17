/** WHAT THE EYE SEES PAINTED on a page: one box per visible mark (a fill, one side of a stroke, an image), cut to the
 *  clip in force, in default user space. The page columns read them (`columns/page-columns.ts`): a column is a white
 *  that nothing visible crosses.
 *  Decides: which painting is visible (not white, not at opacity 0, inside its clip) and which box it shows; how many
 *  marks a page and a document keep at most (`marksLeft`, `keepsPageMarks`), caps against hostile input. What is the
 *  paper is the caller's (`paperArea`, from `columns/column-discriminant.ts#paperAreaOf`, seal of the decoder stage of
 *  11/12/2026): a layout judgement this file receives. A stroke shows its sides, never the area it encloses.
 *  NOT here: the walk over the operators, the graphics state and the layers (`tables/detect/page-walk.ts#walkPage`, the one
 *  walker of a page, which calls these functions); what the boxes mean (`columns/page-columns.ts`).
 *  Written limits: a stroke at stroke opacity 0 is kept, at opacity 0 (see `paintedPathMarks`), so it still bounds a
 *  page column; a white stroke counts as visible (its colour is read for the figures only, 15/12/2026); a stroke's
 *  width is not added to its box; a diagonal stroke side counts as its whole box; a
 *  stroked curve stops at its first curve (`decodePathSubpaths`), so a rounded frame is partly absent (a filled one keeps
 *  its curves as chords, `hasCurves`, 14/12/2026); a white fill
 *  hides nothing under it; a clip (a clipping path, a form XObject's /BBox) is approximated by its bounding box; a
 *  background (over the walker's paper area) filled AND stroked loses its outline too; an IMAGE over the whole page (a
 *  background photo) stays a mark, so such a page has no column. */

import { applyMatrix, type LineSegment, type Matrix2D } from "doc-ir/internal";
import { MAX_OUTLINE_POINTS, type PdfPathOperand } from "./pdf-ops";
import type { AxialGradient } from "./pdf-shading-ours";

export interface MarkBox {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface VisibleMark extends MarkBox {
  kind: "fill" | "stroke" | "image";
  /** What a vector figure needs to draw the mark again (`figures/vector-figures.ts`), nothing else reads it. A fill: its
   *  colour and each of its subpaths apart (Word paints every bar of one colour in ONE fill: its box alone drew five bars
   *  as one block, 08/12/2026), absent past `MAX_SHAPE_POINTS`. */
  color?: string;
  shapes?: { x: number; y: number }[][];
  /** A stroke: its two ends, which its box does not give (a falling line and a rising one share a box). */
  line?: { x1: number; y1: number; x2: number; y2: number };
  /** A stroke: its line width in points, the graphics state's through the CTM (§8.4.3.2; 0 is the thinnest line the
   *  device draws). Its `color` is the stroke colour (§8.6.8), absent in a space we do not convert. */
  width?: number;
  /** The path's box reaches past its decoded points: a curve was lost on the way (the subpath decoder stops at the first
   *  one). A figure holding such a mark is not drawn: it would come out without its curve. */
  isCurved?: true;
  /** A fill drawn with curves, kept as chords in its `shapes` (`pdf-ops.ts#flattenPathSubpaths`): a figure draws it only
   *  when a family of curved ink holds it (`figures/families/`). */
  hasCurves?: true;
  /** A fill painted under the even-odd rule (`f*`, `B*`, `b*`; ISO 32000-1 §8.5.3.3.3): a figure draws its holes so. */
  isEvenOdd?: true;
  /** The index of the operator that painted it in the page's operators, the clock a page's glyphs share
   *  (`glyph-positions.ts#GlyphFragment.runId`): a figure draws its marks and its words in the order the page painted
   *  them. */
  paintedAt?: number;
  /** An image: its resource name, and its placement (the CTM that maps its unit square to the page, §8.9.4). */
  name?: string;
  placement?: Matrix2D;
  /** A fill painted with an axial gradient we read (`./pdf-shading-ours.ts`), its matrix mapping pattern space to the
   *  page. Such a fill has no `color`. */
  gradient?: AxialGradient;
  /** A fill's or a stroke's partial opacity, `ca` or `CA` of the graphics state (§11.6.4.4); absent, opaque. */
  opacity?: number;
}

/** Past this many points, a fill keeps no shapes (and no figure is drawn from it): a bound on ONE fill. Starting value to
 *  calibrate: the chart fills seen hold 5 to 40 points. What a page and a document hold is bounded apart
 *  (`MAX_PAGE_SHAPE_POINTS`, `markWeight`). */
export const MAX_SHAPE_POINTS = 400;

/** Past this many fill points on one page, the next fills keep their box but no shapes, so no figure is drawn from them
 *  (review of 10/12/2026: 20 000 fills of 400 points each held 8 million points on one page). Two figures at the design's
 *  cap of 20 000 points each. Starting value to calibrate. */
export const MAX_PAGE_SHAPE_POINTS = 40_000;

/** Tolerance, in points, between a path's box and the box of its decoded points before a curve is said lost: rounding
 *  in a producer's `minMax`. Starting value to calibrate. */
const CURVE_LOST_PT = 0.5;

/** Bound against a hostile page: past this many marks, a page's marks are dropped and the page flagged (`walkPage`). The
 *  same bound as `columns/page-columns.ts#MAX_COLUMN_OBSTACLES`: past it the page has no column anyway. */
export const MAX_VISIBLE_MARKS = 20_000;

/** The marks a page walk collects. `marks` is undefined when not collected or past the cap (`overflow`). */
export interface MarkCollector {
  /** Above this area a fill or a shading is the paper, no mark: the walker's (`columns/column-discriminant.ts#paperAreaOf`). */
  paperArea: number;
  visible: VisibleMark[] | undefined;
  visibleOverflow: boolean;
  /** The opaque white fills of the page (`whiteFillMark`), kept beside the marks for the figures' pictures only. */
  whiteFills?: VisibleMark[];
  shapePoints: number;
  /** The index of the operator being walked: each mark added carries it (`VisibleMark.paintedAt`). */
  paintedAt?: number;
}

const pointsOf = (mark: VisibleMark): number => {
  let points = 0;
  for (const shape of mark.shapes ?? []) points += shape.length;
  return points;
};

/** What a page's marks weigh in memory: one per mark, plus one per fill point. The document's bound is on this weight
 *  (`MAX_DOCUMENT_VISIBLE_WEIGHT`, `keepsPageMarks`, below). */
export function markWeight(marks: readonly VisibleMark[]): number {
  let weight = marks.length;
  for (const mark of marks) weight += pointsOf(mark);
  return weight;
}

/** Bound on what the visible marks of one document weigh at once (`markWeight`: one per mark, one per fill point):
 *  ten pages at the per-page caps. Starting value: the densest real document seen keeps far less (d55, 36 pages). */
const MAX_DOCUMENT_VISIBLE_WEIGHT = 10 * (MAX_VISIBLE_MARKS + MAX_PAGE_SHAPE_POINTS);

/** How many more marks a page walk may take before its page passes `MAX_VISIBLE_MARKS` (one past, so the overflow is
 *  seen). */
export const marksLeft = (visible: readonly VisibleMark[]): number => MAX_VISIBLE_MARKS - visible.length + 1;

/** The weight of the marks a document keeps so far (`keepsPageMarks`). */
export interface DocumentMarkBudget {
  kept: number;
}

export const createDocumentMarkBudget = (): DocumentMarkBudget => ({ kept: 0 });

/** Whether a page's marks still fit the document's weight; if so they are counted in. Past it, the page keeps no marks
 *  (memory stays bounded however many vector pages a document holds). */
export function keepsPageMarks(budget: DocumentMarkBudget, visible: readonly VisibleMark[] | undefined): boolean {
  const weight = visible === undefined ? 0 : markWeight(visible);
  if (budget.kept + weight > MAX_DOCUMENT_VISIBLE_WEIGHT) return false;
  budget.kept += weight;
  return true;
}

/** The shape points the page may still keep (`addMarks`). */
export const shapePointsLeft = (collector: MarkCollector): number => MAX_PAGE_SHAPE_POINTS - collector.shapePoints;

/** Adds marks under the caps: past `MAX_VISIBLE_MARKS` the page's marks are dropped and the page flagged, never kept
 *  truncated (a truncated list would show whites that are not there); past `MAX_PAGE_SHAPE_POINTS` a fill loses its
 *  shapes. */
export function addMarks(collector: MarkCollector, marks: readonly VisibleMark[]): void {
  if (collector.visible === undefined) return;
  if (collector.visible.length + marks.length > MAX_VISIBLE_MARKS) {
    collector.visible = undefined;
    collector.visibleOverflow = true;
    return;
  }
  for (const painted of marks) {
    const mark = collector.paintedAt === undefined ? painted : { ...painted, paintedAt: collector.paintedAt };
    const points = pointsOf(mark);
    if (collector.shapePoints + points > MAX_PAGE_SHAPE_POINTS) {
      const { shapes: _dropped, ...box } = mark;
      collector.visible.push(box);
    } else {
      collector.shapePoints += points;
      collector.visible.push(mark);
    }
  }
}

/** At most this many white fills a page keeps for the figures' pictures; past it, none more (a bound, as
 *  `MAX_VISIBLE_MARKS`). */
const MAX_WHITE_FILLS = 2_000;

/** An OPAQUE WHITE FILL, as a mark the figures' pictures draw and nothing else reads (16/12/2026): a white fill is no
 *  visible mark (`isSeenFill`), yet it hides what it is painted over. 18-vie-privee p7: Word paints a yellow highlight,
 *  then the chart's white area over it, and the chart's picture came out yellow. Only a fill whose colour we read as
 *  white, at full opacity, inside the paper area; its shapes as for any fill. `undefined` for anything else, and past
 *  `MAX_WHITE_FILLS` already `kept`. */
export function whiteFillMark(
  path: PdfPathOperand,
  state: MarkState,
  paperArea: number,
  kept: number,
): VisibleMark | undefined {
  if (kept >= MAX_WHITE_FILLS) return undefined;
  const paint = path.paint ?? "";
  if (!FILLS.test(paint) || state.isFillUnknown || state.fillAlpha < 1) return undefined;
  if (state.fillColor?.toLowerCase() !== WHITE) return undefined;
  const box = pathBox(path, state.matrix);
  const visible = box === undefined ? undefined : cutToClip(box, state.clip);
  if (visible === undefined) return undefined;
  if (paperArea > 0 && (visible.xMax - visible.xMin) * (visible.yMax - visible.yMin) > paperArea) return undefined;
  const drawing = fillDrawing(path, state.matrix, box!, MAX_SHAPE_POINTS);
  if (drawing.shapes === undefined) return undefined;
  return {
    ...visible,
    kind: "fill",
    color: WHITE,
    shapes: drawing.shapes,
    ...(EVEN_ODD_FILLS.test(paint) ? { isEvenOdd: true as const } : {}),
  };
}

export const FILLS = /fill|Fill/u;
const EVEN_ODD_FILLS = /eoFill|EOFill/u;
const STROKES = /stroke|Stroke/u;
const WHITE = "#ffffff";

/** THE ONE JUDGEMENT of a painted fill, read by the visible marks and by the shelter of white text
 *  (`./glyph-positions.ts`, global split finding 7, 12/12/2026): seen unless at opacity 0 or white. A colour set in a
 *  space we do not convert (`undefined`) counts as seen: the bias is « we publish ». */
export const isSeenFill = (colour: string | undefined, alpha: number): boolean =>
  alpha > 0 && (colour === undefined || colour.toLowerCase() !== WHITE);

/** The opacity an `ExtGState` (`gs`) sets, `ca` for fills and `CA` for strokes (ISO 32000-1 §11.6.4.4); `current` when it
 *  sets none. */
export function readAlpha(args: unknown, current: number, key: "ca" | "CA"): number {
  let alpha = current;
  const entries = (args as unknown[] | null)?.[0];
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      if (Array.isArray(entry) && entry[0] === key && typeof entry[1] === "number") alpha = entry[1];
    }
  }
  return alpha;
}

/** What a painting needs from the graphics state. `clip` is undefined when nothing clips. */
export interface MarkState {
  matrix: Matrix2D;
  clip: MarkBox | undefined;
  fillColor: string;
  /** The fill colour was set in a space we do not convert (a pattern, a separation): it counts as visible, the bias of
   *  `glyph-positions.ts` (« we publish »). */
  isFillUnknown: boolean;
  fillAlpha: number;
  strokeAlpha: number;
  /** The gradient of a pattern fill, its matrix mapping to the page (`./pdf-shading-ours.ts`). */
  fillGradient?: AxialGradient;
  /** The stroke's line width in user space (§8.4.3.2); absent, a hairline. */
  lineWidth?: number;
  /** The stroke colour (§8.6.8); `undefined` in a space we do not convert. Absent, black (the start of a page). */
  strokeColor?: string | undefined;
}

const isFiniteBox = (box: MarkBox): boolean =>
  Number.isFinite(box.xMin) && Number.isFinite(box.xMax) && Number.isFinite(box.yMin) && Number.isFinite(box.yMax);

/** The part of `box` inside `clip`; `undefined` when nothing of it is inside. */
export function cutToClip(box: MarkBox, clip: MarkBox | undefined): MarkBox | undefined {
  if (!isFiniteBox(box)) return undefined;
  if (clip === undefined) return box;
  const cut = {
    xMin: Math.max(box.xMin, clip.xMin),
    xMax: Math.min(box.xMax, clip.xMax),
    yMin: Math.max(box.yMin, clip.yMin),
    yMax: Math.min(box.yMax, clip.yMax),
  };
  return cut.xMin <= cut.xMax && cut.yMin <= cut.yMax ? cut : undefined;
}

/** The box of a path through `matrix`: its `minMax` (curves included) when present, else its points. By loop, never a
 *  spread (a path of 120 000 points overflowed the argument limit once). */
export function pathBox(path: PdfPathOperand, matrix: Matrix2D): MarkBox | undefined {
  const corners =
    path.minMax?.length === 4
      ? [
          [path.minMax[0]!, path.minMax[1]!],
          [path.minMax[2]!, path.minMax[1]!],
          [path.minMax[0]!, path.minMax[3]!],
          [path.minMax[2]!, path.minMax[3]!],
        ]
      : path.subpaths.flatMap((subpath) => subpath.map((point) => [point.x, point.y]));
  let box: MarkBox | undefined;
  for (const [x, y] of corners) {
    const mapped = applyMatrix(matrix, x!, y!);
    box =
      box === undefined
        ? { xMin: mapped.x, xMax: mapped.x, yMin: mapped.y, yMax: mapped.y }
        : {
            xMin: Math.min(box.xMin, mapped.x),
            xMax: Math.max(box.xMax, mapped.x),
            yMin: Math.min(box.yMin, mapped.y),
            yMax: Math.max(box.yMax, mapped.y),
          };
  }
  return box !== undefined && isFiniteBox(box) ? box : undefined;
}

/** The clip after a clipping path (§8.5.4): the old clip narrowed to the path's box. A clip outside everything becomes
 *  an empty box at its corner, so that nothing painted after it shows. */
export function narrowClip(path: PdfPathOperand, state: Pick<MarkState, "matrix" | "clip">): MarkBox | undefined {
  const box = pathBox(path, state.matrix);
  if (box === undefined) return state.clip;
  return cutToClip(box, state.clip) ?? { xMin: box.xMin, xMax: box.xMin - 1, yMin: box.yMin, yMax: box.yMin - 1 };
}

/** The part of a segment inside the clip (Liang-Barsky), its thickness kept; `undefined` when none of it is inside (an
 *  empty clip hides all). Without a clip, the segment itself. */
export function segmentInClip(segment: LineSegment, clip: MarkBox | undefined): LineSegment | undefined {
  if (clip === undefined) return segment;
  if (clip.xMin > clip.xMax || clip.yMin > clip.yMax) return undefined;
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  let enter = 0;
  let leave = 1;
  const edges: [number, number][] = [
    [-dx, segment.x1 - clip.xMin],
    [dx, clip.xMax - segment.x1],
    [-dy, segment.y1 - clip.yMin],
    [dy, clip.yMax - segment.y1],
  ];
  for (const [direction, room] of edges) {
    if (direction === 0) {
      if (room < 0) return undefined;
      continue;
    }
    const at = room / direction;
    if (direction < 0) enter = Math.max(enter, at);
    else leave = Math.min(leave, at);
    if (enter > leave) return undefined;
  }
  if (enter === 0 && leave === 1) return segment;
  return {
    ...segment,
    x1: segment.x1 + enter * dx,
    y1: segment.y1 + enter * dy,
    x2: segment.x1 + leave * dx,
    y2: segment.y1 + leave * dy,
  };
}

/** The sides of a stroked path, one thin box per straight segment, each cut to the clip; at most `limit` of them (the
 *  caller's cap: a path of 200 000 points is ONE operator). */
function strokeMarks(path: PdfPathOperand, state: MarkState, limit: number): VisibleMark[] {
  const marks: VisibleMark[] = [];
  // A stroke paints half its width on each side of its path: a side lying just outside the clip still shows its inner
  // half. Word clips a chart 0.03 pt inside its frame's top side, which was dropped (06 p100, 09/12/2026).
  const { a, b, c, d } = state.matrix;
  const width = (state.lineWidth ?? 0) * Math.sqrt(Math.abs(a * d - b * c));
  const half = width / 2;
  // What a figure draws the stroke with (`figures/figure-svg.ts`): Word's chart lines came out grey hairlines (06 p63).
  const colour = "strokeColor" in state ? state.strokeColor : "#000000";
  const paint = { width, ...(colour === undefined ? {} : { color: colour }), ...opacityOf(state.strokeAlpha) };
  const clip =
    state.clip === undefined || half === 0 || state.clip.xMin > state.clip.xMax || state.clip.yMin > state.clip.yMax
      ? state.clip
      : {
          xMin: state.clip.xMin - half,
          xMax: state.clip.xMax + half,
          yMin: state.clip.yMin - half,
          yMax: state.clip.yMax + half,
        };
  for (const subpath of path.subpaths) {
    for (let index = 1; index < subpath.length && marks.length < limit; index += 1) {
      const from = applyMatrix(state.matrix, subpath[index - 1]!.x, subpath[index - 1]!.y);
      const to = applyMatrix(state.matrix, subpath[index]!.x, subpath[index]!.y);
      const side = cutToClip(
        {
          xMin: Math.min(from.x, to.x),
          xMax: Math.max(from.x, to.x),
          yMin: Math.min(from.y, to.y),
          yMax: Math.max(from.y, to.y),
        },
        clip,
      );
      if (side !== undefined)
        marks.push({ ...side, kind: "stroke", ...paint, line: { x1: from.x, y1: from.y, x2: to.x, y2: to.y } });
    }
  }
  return marks;
}

/** The visible marks of one painted path. A fill shows its box; a stroke its sides; a path both filled and stroked shows
 *  its fill box (which holds its sides). A fill over `paperArea` (the caller's paper) is no mark. */
export function paintedPathMarks(
  path: PdfPathOperand,
  state: MarkState,
  paperArea: number,
  limit: number,
  shapesLeft = Infinity,
): VisibleMark[] {
  const paint = path.paint ?? "";
  const seenFill = FILLS.test(paint) && isSeenFill(state.isFillUnknown ? undefined : state.fillColor, state.fillAlpha);
  // A stroke at stroke opacity 0 stays a mark, carrying its opacity: Word frames a chart's area so (06 p9, the donut's
  // frame at `CA 0`), and that frame bounds the figure (`figures/figure-frames.ts`), which draws nothing of it. Until
  // 15/12/2026 `CA` was not read at all, and every such stroke counted as visible here.
  const seenStroke = STROKES.test(paint);
  if (seenFill) {
    const box = pathBox(path, state.matrix);
    const visible = box === undefined ? undefined : cutToClip(box, state.clip);
    if (visible === undefined) return [];
    const area = (visible.xMax - visible.xMin) * (visible.yMax - visible.yMin);
    if (paperArea > 0 && area > paperArea) return [];
    const rule = EVEN_ODD_FILLS.test(paint) ? { isEvenOdd: true as const } : {};
    return [
      {
        ...visible,
        kind: "fill",
        ...fillPaintOf(state),
        ...rule,
        ...fillDrawing(path, state.matrix, box!, shapesLeft),
      },
    ];
  }
  const strokes = seenStroke ? strokeMarks(path, state, limit) : [];
  return isCurveLost(path, state.matrix) ? strokes.map((mark) => ({ ...mark, isCurved: true as const })) : strokes;
}

/** What a fill is painted with: its colour; a gradient read; nothing known (a pattern we do not read, a space we do not
 *  convert). A colour not read is never the stale one of the graphics state: until 15/12/2026 it came out black. */
function fillPaintOf(state: MarkState): { color?: string; gradient?: AxialGradient; opacity?: number } {
  if (!state.isFillUnknown) return { color: state.fillColor, ...opacityOf(state.fillAlpha) };
  return state.fillGradient === undefined ? {} : { gradient: state.fillGradient, ...opacityOf(state.fillAlpha) };
}

/** An opacity below 1 as a mark carries it, 0 included; none at full opacity. A value out of [0, 1] (§11.6.4.4: a number
 *  from 0.0 to 1.0) is clamped into it: below 0 it is 0, past 1 it is full. */
const opacityOf = (alpha: number): { opacity?: number } => (alpha < 1 ? { opacity: Math.max(0, alpha) } : {});

/** Does the path's box reach past the box of its decoded points? Then a curve was lost (see `VisibleMark.isCurved`). */
function isCurveLost(path: PdfPathOperand, matrix: Matrix2D): boolean {
  if (path.minMax?.length !== 4) return false;
  const declared = pathBox(path, matrix);
  const { minMax: _declared, ...points } = path;
  const decoded = pathBox(points, matrix);
  if (declared === undefined) return false;
  if (decoded === undefined) return true;
  return (
    decoded.xMin - declared.xMin > CURVE_LOST_PT ||
    declared.xMax - decoded.xMax > CURVE_LOST_PT ||
    decoded.yMin - declared.yMin > CURVE_LOST_PT ||
    declared.yMax - decoded.yMax > CURVE_LOST_PT
  );
}

/** A fill's subpaths in page space, or the flag that a curve of it was lost; nothing past `MAX_SHAPE_POINTS`. */
function fillDrawing(
  path: PdfPathOperand,
  matrix: Matrix2D,
  box: MarkBox,
  shapesLeft: number,
): { shapes?: { x: number; y: number }[][]; isCurved?: true; hasCurves?: true } {
  // A fill whose curves the reader cut into chords (`outlines`, under the same cap) lost nothing.
  const { outlines } = path;
  if (outlines === undefined && (isCurveLost(path, matrix) || (path.subpaths.length === 0 && box.xMax > box.xMin)))
    return { isCurved: true };
  const subpaths = outlines ?? path.subpaths;
  let points = 0;
  for (const subpath of subpaths) points += subpath.length;
  // Chords cut by flatness have their own cap (`pdf-ops.ts#flattenFillOutlines`).
  if (points > (outlines === undefined ? MAX_SHAPE_POINTS : MAX_OUTLINE_POINTS)) return {};
  // Past the page's budget `addMarks` drops the shapes: they are not transformed first (a form drawn many times shares
  // its chords, `pdf-paths-ours.ts#copyPainted`; fourth review of 14/12/2026).
  if (points > shapesLeft) return outlines === undefined ? {} : { hasCurves: true };
  return {
    shapes: subpaths.map((subpath) => subpath.map((point) => applyMatrix(matrix, point.x, point.y))),
    ...(outlines === undefined ? {} : { hasCurves: true as const }),
  };
}

/** A shading (`sh`, §8.7.4.2) paints its whole clip: with a clip, that box; with none, the page, which is the paper. */
export function shadingMark(state: MarkState, paperArea: number): VisibleMark | undefined {
  if (state.clip === undefined || state.fillAlpha <= 0) return undefined;
  const { xMin, xMax, yMin, yMax } = state.clip;
  if (xMax < xMin || yMax < yMin) return undefined;
  if (paperArea > 0 && (xMax - xMin) * (yMax - yMin) > paperArea) return undefined;
  return { xMin, xMax, yMin, yMax, kind: "fill" };
}

/** An image is painted in the unit square through the CTM (ISO 32000-1 §8.9.4); only its part inside the clip shows. */
export function imageMark(state: MarkState): VisibleMark | undefined {
  if (state.fillAlpha <= 0) return undefined;
  const unitSquare: PdfPathOperand = { paintOperator: 0, subpaths: [], minMax: [0, 0, 1, 1] };
  const box = pathBox(unitSquare, state.matrix);
  const visible = box === undefined ? undefined : cutToClip(box, state.clip);
  return visible === undefined ? undefined : { ...visible, kind: "image" };
}
