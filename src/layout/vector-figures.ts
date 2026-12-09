/**
 * The VECTOR FIGURES of a page (a chart, a diagram drawn with shapes), found by two readings that must agree (decided
 * 08/12/2026, family C of the 52-page review: a chart's labels came out as a table):
 *
 * 1. **What reads as labels.** The runs that read as a figure's labels by their geometry (`./figure-labels.ts`; until
 *    09/12/2026, Word's `/Artifact` marks, ISO 32000-1 §14.8.2.2, which the owner took out of the product that day) away
 *    from the page's head and foot are grouped by nearness; a group, with the ink painted around it, is a candidate.
 * 2. **What the eye sees.** In the same place, the painted marks grouped by touch: a group is a figure's ink when it
 *    holds `MIN_SOLID` solid shapes (bars, areas, not rules) or `MIN_OBLIQUE` oblique strokes (the lines of a line chart).
 *
 * The candidate stands when the second reading covers at least `CONCORD_SHARE` of it. Measured on 117 PDFs (08/12/2026):
 * reading 1 alone gave 60 figures on 50 pages, 3 false in a sample of 10 (a producer, Canva, tags whole sections
 * `/Artifact`; a page foot); reading 2 alone gave 298 on 203 pages, mostly tables with shaded cells (3 real in 16). Their
 * agreement: 32 figures at a coverage of 0.21 to 1.0, the Canva pages at 0 to 0.03.
 *
 * The figures below were measured with the marks; the geometric labels' own measure is in `./figure-labels.ts`.
 *
 * A CLOSED FRAME bounds the figure its ink touches (`./figure-frames.ts`), and inside a frame that holds a chart's ink
 * every text is the chart's, label or not (a title of twelve words, labels our table detector took for a table).
 *
 * Abstentions (today's output stays): a run that is NOT a label inside the box and outside a chart's frame (real
 * content); a rotated run (its
 * angle is not known); a picture (a mixed drawing); a mark whose curve was lost, or a fill too large to keep its shapes
 * (`extractor/pdf-visible-marks.ts`); a box over `BACKGROUND_SHARE` of the page; past `MAX_REGION_MARKS` marks.
 *
 * Missed on purpose, a written limit: a diagram drawn on the page without text; the misses of `./figure-labels.ts`; a
 * line chart whose point markers are curves (06 p38, the two lower charts: curves are not drawn again); a horizontal bar
 * chart, whose bars are as low as shaded cells (06 p88: no chart's ink, so its frame's title still refuses it).
 * Pure: no PDF, no IR. Drawn by `./figure-svg.ts`.
 */

import { closedFrames, holdsChartInk } from "./figure-frames";

/** A text run as the figures read it. */
export interface FigureRun {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  isLabel: boolean;
  isRotated: boolean;
  isBold?: boolean;
}

/** A painted mark as the figures read it (`extractor/pdf-visible-marks.ts#VisibleMark`). */
export interface FigureMark {
  kind: "fill" | "stroke" | "image";
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  color?: string;
  shapes?: { x: number; y: number }[][];
  line?: { x1: number; y1: number; x2: number; y2: number };
  isCurved?: true;
}

export interface Box {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/** One figure: its box, the runs it draws (taken out of the page's text), the marks it draws. */
export interface VectorFigure<R extends FigureRun = FigureRun> {
  box: Box;
  runs: R[];
  marks: FigureMark[];
}

/** Two artifact runs closer than this (points) belong to one figure. Starting value to calibrate: the labels of one chart
 *  seen stand 10 to 25 pt apart, two charts of one page 30 pt and more. */
const ART_GAP_PT = 30;
/** The ink of a candidate: the marks within this distance of its text. Starting value to calibrate: a bar's value label
 *  sits 2 to 8 pt above it, an axis label 4 to 20 pt from its axis. */
const INK_NEAR_PT = 24;
/** Marks closer than this touch, for the second reading. Starting value to calibrate. */
const TOUCH_PT = 6;
/** A solid shape: both sides at least this long. Below it, a rule or a tick. Starting value to calibrate. */
const SOLID_PT = 3;
const MIN_SOLID = 2;
/** A stroke is oblique when it rises or falls by more than this over its length. */
const OBLIQUE_PT = 0.5;
const MIN_OBLIQUE = 2;
/** The labels of an ink group: the runs within `LABEL_PT` of it, then within `GROW_PT` of what they make, one line away at
 *  a time. Starting values to calibrate. */
const LABEL_PT = 24;
const GROW_PT = 14;
/** A run of this many words or more is prose: no figure holds it. Starting value to calibrate. */
const PROSE_WORDS = 12;
/** The head and foot of a page, as a share of its height: running heads are artifacts, never a figure's words. */
const MARGIN_SHARE = 0.08;
/** The share of a candidate the second reading must cover. Measured: real charts 0.21 to 1.0, artifact sections 0 to
 *  0.03 (see the header). */
const CONCORD_SHARE = 0.2;
/** A frame at most this many times the area of the ink it holds is the figure's own; a larger one frames a page or a
 *  section. Starting value to calibrate: 1.1 (05 p6) to 1.6 (06 p31) measured. */
const FRAME_MAX_RATIO = 3;
/** A figure's box, and the closed frames that bound it (`./figure-frames.ts`). */
interface Found {
  box: Box;
  frames: readonly Box[];
}

/** Above this share of the page, a box is the page itself. The same value as `pdf-visible-marks.ts#BACKGROUND_SHARE`. */
const BACKGROUND_SHARE = 0.8;
/** Bounds against a hostile page: past these, no figure on the page. */
const MAX_REGION_MARKS = 2_000;
const MAX_ARTIFACT_RUNS = 500;

const runBox = (run: FigureRun): Box => ({
  xMin: run.x,
  xMax: run.x + run.width,
  yMin: run.y - 0.22 * run.fontSize,
  yMax: run.y + 0.78 * run.fontSize,
});
const near = (a: Box, b: Box, gap: number): boolean =>
  a.xMin - gap <= b.xMax && b.xMin - gap <= a.xMax && a.yMin - gap <= b.yMax && b.yMin - gap <= a.yMax;
const union = (boxes: readonly Box[]): Box => {
  let box = { ...boxes[0]! };
  for (const other of boxes)
    box = {
      xMin: Math.min(box.xMin, other.xMin),
      xMax: Math.max(box.xMax, other.xMax),
      yMin: Math.min(box.yMin, other.yMin),
      yMax: Math.max(box.yMax, other.yMax),
    };
  return box;
};
const area = (box: Box): number => Math.max(0, box.xMax - box.xMin) * Math.max(0, box.yMax - box.yMin);
const overlap = (a: Box, b: Box): number =>
  area({
    xMin: Math.max(a.xMin, b.xMin),
    xMax: Math.min(a.xMax, b.xMax),
    yMin: Math.max(a.yMin, b.yMin),
    yMax: Math.min(a.yMax, b.yMax),
  });
const centreIn = (box: Box, inside: Box): boolean => {
  const x = (box.xMin + box.xMax) / 2;
  const y = (box.yMin + box.yMax) / 2;
  return x >= inside.xMin && x <= inside.xMax && y >= inside.yMin && y <= inside.yMax;
};

/** Items grouped by nearness (union-find); the caller bounds their number. */
function groupsOf<T>(items: readonly T[], boxOf: (item: T) => Box, gap: number): T[][] {
  const parent = items.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root]!;
    parent[index] = root;
    return root;
  };
  for (let a = 0; a < items.length; a += 1)
    for (let b = a + 1; b < items.length; b += 1)
      if (near(boxOf(items[a]!), boxOf(items[b]!), gap)) parent[find(a)] = find(b);
  const groups = new Map<number, T[]>();
  items.forEach((item, index) => groups.set(find(index), [...(groups.get(find(index)) ?? []), item]));
  return [...groups.values()];
}

const isSolid = (mark: FigureMark): boolean =>
  mark.kind === "fill" && mark.xMax - mark.xMin >= SOLID_PT && mark.yMax - mark.yMin >= SOLID_PT;
const isOblique = (mark: FigureMark): boolean =>
  mark.line !== undefined &&
  Math.abs(mark.line.x2 - mark.line.x1) > OBLIQUE_PT &&
  Math.abs(mark.line.y2 - mark.line.y1) > OBLIQUE_PT;
const wordCount = (run: FigureRun): number => run.text.trim().split(/\s+/u).length;

/** The second reading: the boxes of the ink groups (with their labels) among `marks`. */
function inkFigures(marks: readonly FigureMark[], runs: readonly FigureRun[]): Box[] {
  const boxes: Box[] = [];
  for (const group of groupsOf(marks, (mark) => mark, TOUCH_PT)) {
    const solids = group.filter(isSolid).length;
    const obliques = group.filter(isOblique).length;
    if (solids < MIN_SOLID && obliques < MIN_OBLIQUE) continue;
    let box = union(group);
    const labels = new Set<FigureRun>();
    for (let grown = true; grown;) {
      grown = false;
      for (const run of runs) {
        if (labels.has(run) || !near(runBox(run), box, labels.size === 0 ? LABEL_PT : GROW_PT)) continue;
        labels.add(run);
        box = union([box, runBox(run)]);
        grown = true;
      }
    }
    if (![...labels].some((run) => wordCount(run) >= PROSE_WORDS)) boxes.push(box);
  }
  return boxes;
}

/** Why a candidate box is not drawn, or `undefined` when it may be. */
function refusal(
  { box, frames }: Found,
  runs: readonly FigureRun[],
  marks: readonly FigureMark[],
  page: Box,
): string | undefined {
  if (area(box) > BACKGROUND_SHARE * area(page)) return "page";
  for (const run of runs) {
    if (!centreIn(runBox(run), box)) continue;
    // Inside a chart's own frame every text is the chart's (a title of twelve words, the labels of two charts in a table
    // whose gridlines our detector read: 06 p88, p38). A frame without a chart's ink is a table's (05a p1).
    const isChartText = frames.some(
      (frame) => centreIn(runBox(run), frame) && holdsChartInk(frame, marks, run.fontSize),
    );
    if (!run.isLabel && !isChartText) return "content";
    if (run.isRotated) return "rotated";
  }
  for (const mark of marks) {
    if (overlap(mark, box) === 0) continue;
    if (mark.kind === "image") return "picture";
    if (mark.isCurved === true || (mark.kind === "fill" && mark.shapes === undefined)) return "curve";
  }
  return undefined;
}

/** The vector figures of one page, in no order. Every run whose centre lies in a figure is drawn by it. */
export function findVectorFigures<R extends FigureRun>(
  runs: readonly R[],
  marks: readonly FigureMark[],
  page: { width: number; height: number },
): VectorFigure<R>[] {
  const inked = runs.filter((run) => run.text.trim() !== "");
  const pageBox = { xMin: 0, xMax: page.width, yMin: 0, yMax: page.height };
  const declared = inked.filter(
    (run) =>
      run.isLabel && !run.isRotated && run.y > MARGIN_SHARE * page.height && run.y < (1 - MARGIN_SHARE) * page.height,
  );
  if (declared.length === 0 || declared.length > MAX_ARTIFACT_RUNS) return [];
  const drawable = marks.filter((mark) => mark.kind !== "image" && mark.xMax - mark.xMin <= 0.9 * page.width);
  const found: Found[] = [];
  const frames = closedFrames(drawable);
  for (const group of groupsOf(declared, runBox, ART_GAP_PT)) {
    const text = union(group.map(runBox));
    const ink = drawable.filter((mark) => near(mark, text, INK_NEAR_PT));
    if (ink.length < 2 || ink.length > MAX_REGION_MARKS) continue;
    const candidate = union([text, ...ink]);
    const region = drawable.filter((mark) => near(mark, candidate, TOUCH_PT));
    if (region.length > MAX_REGION_MARKS) continue;
    const confirmed = inkFigures(region, inked).filter((box) => overlap(box, candidate) > 0);
    const covered = confirmed.reduce((sum, box) => sum + overlap(box, candidate), 0);
    if (covered < CONCORD_SHARE * area(candidate)) continue;
    // A CLOSED FRAME the ink touches bounds the figure (`./figure-frames.ts`): the labels chained beyond it stay text.
    const inkArea = area(union(confirmed));
    const touched = frames.filter(
      (frame) => confirmed.some((box) => overlap(frame, box) > 0) && area(frame) <= FRAME_MAX_RATIO * inkArea,
    );
    const box = union(touched.length > 0 ? [...touched, ...confirmed] : [candidate, ...confirmed]);
    found.push({ box, frames: touched });
  }
  // Boxes that overlap are one figure; a merged box is judged again.
  const merged = groupsOf(found, (entry) => entry.box, 0).map((entries) => ({
    box: union(entries.map((entry) => entry.box)),
    frames: entries.flatMap((entry) => entry.frames),
  }));
  return merged
    .filter((entry) => refusal(entry, inked, marks, pageBox) === undefined)
    .map(({ box }) => ({
      box,
      runs: inked.filter((run) => centreIn(runBox(run), box)),
      marks: drawable.filter((mark) => centreIn(mark, box)),
    }));
}
