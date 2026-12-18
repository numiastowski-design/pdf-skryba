/**
 * The VECTOR FIGURES of a page (a chart, a diagram drawn with shapes), found by two readings that must agree (decided
 * 08/12/2026, family C of the 52-page review: a chart's labels came out as a table):
 *
 * 1. **What reads as labels.** The runs that read as a figure's labels by their geometry (`./figure-labels.ts`; until
 *    09/12/2026, Word's `/Artifact` marks, ISO 32000-1 §14.8.2.2, which the owner took out of the product that day) away
 *    from the page's head and foot are grouped by nearness; a group, with the ink painted around it, is a candidate.
 * 2. **What the eye sees.** In the same place, the painted marks grouped by touch: a group is a figure's ink when it
 *    holds `MIN_SOLID` solid shapes (bars, areas, not rules) or `MIN_OBLIQUE` oblique strokes (the lines of a line chart),
 *    or when a family of chart ink holds it (`./families/`: a single line on its scale, 14/12/2026).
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
 * angle is not known); a picture (a mixed drawing); a mark whose curve was lost (a curved stroke), or a fill too large to
 * keep its shapes (`extractor/pdf-visible-marks.ts`); curved fills no family holds (`./families/`, 14/12/2026: a logo, a
 * watermark); a box over `BACKGROUND_SHARE` of the page; past `MAX_REGION_MARKS` marks, or
 * `MAX_PAGE_PAIRS` compared on the page; a picture past `MAX_FIGURE_PATHS` paths or `MAX_FIGURE_POINTS` points; an ink
 * group past `MAX_ARTIFACT_RUNS` labels.
 *
 * Accepted limit (14/12/2026): a logo drawn in paths, with no text, has no candidate and is not published
 * (`sd-5832532` p1, the Atos logo: filled curves, no image to decode; 17/12/2026, dgf p1: the « 4 » square before
 * « Pavois 4 », one rounded fill, three white strokes, three discs); a rule for wordless ink would take shaded cells too.
 * Missed on purpose, a written limit: a diagram drawn on the page without text; the misses of `./figure-labels.ts`; a horizontal bar
 * chart, whose bars are as low as shaded cells (06 p88: no chart's ink, so its frame's title still refuses it).
 * Pure: no PDF, no IR. Drawn by `./figure-svg.ts`.
 */

import { itemsBetween } from "../util";
import {
  curveFactsOf,
  curveFamilyOf,
  inkFactsOf,
  inkFamilyOf,
  legendFactsOf,
  legendFamilyOf,
  scalesOf,
  type CurveFamily,
  type Scales,
  type Segment,
} from "./families";
import { chartInkOver, closedFrames, isBars, type CellGrid } from "./figure-frames";
import { area, centreIn, groupsOf, near, overlap, runBox, runCentre, union, type Box } from "./figure-geometry";

/** A text run as the figures read it. */
export interface FigureRun {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  isLabel: boolean;
  isRotated: boolean;
  /** A turned run's writing direction on the page, a unit vector (its text matrix's first row): drawn so in the figure's
   *  picture (`./figure-svg.ts`). Absent, level. */
  direction?: { x: number; y: number } | undefined;
  isBold?: boolean;
  /** The colour its letters are filled with (`extractor/pdf-source.ts#PdfTextRun.color`); absent, black. */
  color?: string | undefined;
  /** The run reads as prose (`./figure-labels.ts#proseRuns`): a figure's labels never grow through the first or last
   *  line of a paragraph (`edge`), and an ink group whose labels reach a long stretch (`long`) is no figure's. */
  prose?: "long" | "edge" | undefined;
  /** The index of the operator that painted it (`extractor/pdf-source.ts#PdfTextRun.paintedAt`): its place among the
   *  marks in the figure's picture (`./figure-svg.ts`). */
  paintedAt?: number | undefined;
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
  /** A stroke's line width in points (`extractor/pdf-visible-marks.ts`); its `color` is the stroke colour. */
  width?: number;
  isCurved?: true;
  /** A fill drawn with curves, kept as chords: drawn only when a family of curved ink holds its group (`./families/`). */
  hasCurves?: true;
  /** A fill painted under the even-odd rule: its holes are drawn so (`./figure-svg.ts`). */
  isEvenOdd?: true;
  /** The index of the operator that painted it (`extractor/pdf-visible-marks.ts#VisibleMark.paintedAt`). */
  paintedAt?: number;
  /** An image: its resource name and the matrix that places its unit square on the page (§8.9.4). */
  name?: string;
  placement?: {
    readonly a: number;
    readonly b: number;
    readonly c: number;
    readonly d: number;
    readonly e: number;
    readonly f: number;
  };
  /** A partial opacity (`extractor/pdf-visible-marks.ts#VisibleMark.opacity`); absent, opaque. */
  opacity?: number;
  /** A fill painted with an axial gradient (`extractor/pdf-shading-ours.ts`): its axis in pattern space, the matrix to
   *  the page, its stops. Drawn so (`./figure-svg.ts`). */
  gradient?: {
    readonly from: { readonly x: number; readonly y: number };
    readonly to: { readonly x: number; readonly y: number };
    readonly matrix: {
      readonly a: number;
      readonly b: number;
      readonly c: number;
      readonly d: number;
      readonly e: number;
      readonly f: number;
    };
    readonly stops: readonly { readonly offset: number; readonly color: string }[];
  };
}

export type { Box } from "./figure-geometry";

/** One figure: its box, the runs it draws (taken out of the page's text), the marks it draws. */
export interface VectorFigure<R extends FigureRun = FigureRun> {
  box: Box;
  runs: R[];
  marks: FigureMark[];
  /** The closed frames that bound it (`./figure-frames.ts`): two or more are charts side by side, read one by one. */
  frames?: readonly Box[];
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
 *  section. Starting value to calibrate, measured on the 76 frames a confirmed ink touches (14/12/2026): 72 from 0.02 to
 *  2.62, the pies' frames 3.07 (06 p82) and 4.98 (06 p87); then the section frames, 8.26 (06 p100) and 12.85 (06 p102). */
const FRAME_MAX_RATIO = 6;
/** Past this ratio (the 72 chart frames' 2.62, rounded up), a frame bounds the figure only when it holds no paragraph:
 *  `FRAME_PARAGRAPH_LINES` lines or more of runs that are not labels, or `FRAME_LONG_LINES` lines of prose (twelve words
 *  or more). A chart's title and its source line stay in; a one-line sentence reads as a title, a written limit
 *  (reviews of 14/12/2026). Starting values to calibrate. */
const FRAME_PROSE_RATIO = 3;
const FRAME_PARAGRAPH_LINES = 3;
const FRAME_LONG_LINES = 2;
/** A figure's box, and the closed frames that bound it (`./figure-frames.ts`). */
interface Found {
  box: Box;
  frames: readonly Box[];
}

/** Above this share of the page, a box is the page itself. The same value as `columns/rules.ts#PAPER_SHARE`. */
const BACKGROUND_SHARE = 0.8;
/** Bounds against a hostile page: past these, no figure on the page. `MAX_ARTIFACT_RUNS` bounds the labels of one ink
 *  group too: past it, the group is no figure. */
const MAX_REGION_MARKS = 2_000;
const MAX_ARTIFACT_RUNS = 500;
/** The design's caps on one figure's picture (review of 10/12/2026: nothing bounded its SVG): past them, the figure is
 *  not drawn and its text stays. */
const MAX_FIGURE_PATHS = 2_000;
/** The pairs of marks one page may compare while grouping its candidates' ink (`groupsOf` compares every pair of a
 *  region): one full region. Each candidate groups its region again, and twelve candidates under one band of 1 900 rules
 *  took a second (review of 10/12/2026). Past it, no figure on the page. */
const MAX_PAGE_PAIRS = MAX_REGION_MARKS * MAX_REGION_MARKS;
export const MAX_FIGURE_POINTS = 20_000;

const isSolid = (mark: FigureMark): boolean =>
  mark.kind === "fill" && mark.xMax - mark.xMin >= SOLID_PT && mark.yMax - mark.yMin >= SOLID_PT;
const isOblique = (mark: FigureMark): boolean =>
  mark.line !== undefined &&
  Math.abs(mark.line.x2 - mark.line.x1) > OBLIQUE_PT &&
  Math.abs(mark.line.y2 - mark.line.y1) > OBLIQUE_PT;
const wordCount = (run: FigureRun): number => run.text.trim().split(/\s+/u).length;

/** The runs with their boxes, sorted by the boxes' foot, and the tallest box: each label search looks at a window. */
interface PlacedRuns {
  placed: { run: FigureRun; box: Box }[];
  tallest: number;
}

function placeRuns(runs: readonly FigureRun[]): PlacedRuns {
  const placed = runs.map((run) => ({ run, box: runBox(run) })).sort((a, b) => a.box.yMin - b.box.yMin);
  let tallest = 0;
  for (const { box } of placed) tallest = Math.max(tallest, box.yMax - box.yMin);
  return { placed, tallest };
}

/** The labels of an ink group: the first run within `LABEL_PT` of its box, in the runs' order (one inside it first), then every run within
 *  `GROW_PT` of what they make (a fixed point: the box only grows). `undefined` past `MAX_ARTIFACT_RUNS` labels. */
function labelsOf(
  runs: readonly FigureRun[],
  placed: PlacedRuns,
  ink: Box,
): { labels: FigureRun[]; box: Box } | undefined {
  // A run inside the ink first: the page's first run near it may be a heading above the figure (49 p8, 17/12/2026: the
  // labels grew from « 1.6.1. » into its heading's twelve words, and the diagram was refused).
  const isSeed = (run: FigureRun): boolean => run.prose !== "edge" && near(runBox(run), ink, LABEL_PT);
  const first = runs.find((run) => isSeed(run) && centreIn(runBox(run), ink)) ?? runs.find((run) => isSeed(run));
  if (first === undefined) return { labels: [], box: ink };
  const labels = new Set<FigureRun>([first]);
  let box = union([ink, runBox(first)]);
  for (let grown = true; grown;) {
    grown = false;
    const window = itemsBetween(
      placed.placed,
      box.yMin - GROW_PT - placed.tallest,
      box.yMax + GROW_PT,
      (entry) => entry.box.yMin,
    );
    for (const { run, box: placedBox } of window) {
      if (labels.has(run) || run.prose === "edge" || !near(placedBox, box, GROW_PT)) continue;
      labels.add(run);
      if (labels.size > MAX_ARTIFACT_RUNS) return undefined;
      box = union([box, placedBox]);
      grown = true;
    }
  }
  return { labels: [...labels], box };
}

/** A group the general count misses, which a family of chart ink holds (`./families/`): a single line on its scale. The
 *  region's scales and the runs' centres are measured once, on the first group that needs them. */
function familyInk(
  marks: readonly FigureMark[],
  runs: readonly FigureRun[],
): (group: readonly FigureMark[]) => boolean {
  let measured: { scales: Scales; centres: { x: number; y: number }[] } | undefined;
  return (group) => {
    if (!group.some(isOblique)) return false;
    measured ??= {
      scales: scalesOf(marks),
      centres: runs.map(runCentre),
    };
    return inkFamilyOf(inkFactsOf(group, measured.scales, isOblique, measured.centres)) !== undefined;
  };
}

/** The closed frame that holds an ink group whole and is its own (at most `FRAME_MAX_RATIO` times its area), holding a
 *  chart's ink (`hasChartInk`, at the size of its smallest text): the chart's area, which Word draws around its title,
 *  plot and legend. `undefined` when none does. */
function ownFrame(
  ink: Box,
  frames: readonly Box[],
  runs: readonly FigureRun[],
  hasChartInk: (box: Box, textSize: number) => boolean,
): { frame: Box; inside: FigureRun[] } | undefined {
  for (const frame of frames) {
    const holds =
      frame.xMin - TOUCH_PT <= ink.xMin &&
      frame.xMax + TOUCH_PT >= ink.xMax &&
      frame.yMin - TOUCH_PT <= ink.yMin &&
      frame.yMax + TOUCH_PT >= ink.yMax;
    if (!holds || area(frame) > FRAME_MAX_RATIO * Math.max(area(ink), 1)) continue;
    const inside = runs.filter((run) => centreIn(runBox(run), frame));
    const size = Math.min(...inside.map((run) => run.fontSize));
    if (inside.length > 0 && hasChartInk(frame, size)) return { frame, inside };
  }
  return undefined;
}

/** The second reading: the boxes of the ink groups (with their labels) among `marks`. An ink group inside its own closed
 *  frame (`ownFrame`) takes the frame's texts as its labels, and no text beyond it (16/12/2026: 18-vie-privee p7's
 *  labels grew into the sentence above the frame; 16-exactitude p6's category axis, its labels 0.3 em apart, reads as one
 *  stretch of fourteen words). The frame still refuses it when it holds a paragraph: `FRAME_LONG_LINES` lines of prose. */
function inkFigures(
  marks: readonly FigureMark[],
  runs: readonly FigureRun[],
  placed: PlacedRuns,
  framing: {
    frames: readonly Box[];
    hasChartInk: (box: Box, textSize: number) => boolean;
    centres: readonly { x: number; y: number }[];
  },
): Box[] {
  const boxes: Box[] = [];
  const isFamilyInk = familyInk(marks, runs);
  for (const group of groupsOf(marks, (mark) => mark, TOUCH_PT)) {
    const solids = group.filter(isSolid).length;
    const obliques = group.filter(isOblique).length;
    // A series of bars painted in one fill is one mark: a family of bars holds it (16/12/2026, 18-vie-privee p7).
    const isInk =
      solids >= MIN_SOLID ||
      obliques >= MIN_OBLIQUE ||
      group.some((mark) => isBars(mark, framing.centres)) ||
      isFamilyInk(group);
    if (!isInk) continue;
    const framed = ownFrame(union(group), framing.frames, runs, framing.hasChartInk);
    if (framed !== undefined) {
      // A legend entry is no prose, however long (`./families/legend-entries.ts`, 55-PA p19, 17/12/2026).
      const long = framed.inside.filter(
        (run) => run.prose === "long" && legendFamilyOf(legendFactsOf(run, marks)) === undefined,
      );
      if (new Set(long.map((run) => Math.round(run.y))).size < FRAME_LONG_LINES)
        boxes.push(union([framed.frame, ...group]));
      continue;
    }
    const grown = labelsOf(runs, placed, union(group));
    if (grown !== undefined && !grown.labels.some((run) => wordCount(run) >= PROSE_WORDS || run.prose === "long"))
      boxes.push(grown.box);
  }
  return boxes;
}

/** Why a candidate box is not drawn, or `undefined` when it may be. */
function refusal(
  { box, frames }: Found,
  runs: readonly FigureRun[],
  marks: readonly FigureMark[],
  page: Box,
  hasChartInk: (box: Box, textSize: number) => boolean,
): string | undefined {
  if (area(box) > BACKGROUND_SHARE * area(page)) return "page";
  for (const run of runs) {
    if (!centreIn(runBox(run), box)) continue;
    // Inside a chart's own frame every text is the chart's (a title of twelve words, the labels of two charts in a table
    // whose gridlines our detector read: 06 p88, p38). A frame without a chart's ink is a table's (05a p1).
    const isChartText = frames.some((frame) => centreIn(runBox(run), frame) && hasChartInk(frame, run.fontSize));
    if (!run.isLabel && !isChartText) return "content";
    // A turned run is drawn turned only inside a chart's frame (an axis title, 16-exactitude p6, 16/12/2026).
    if (run.isRotated && (!isChartText || run.direction === undefined)) return "rotated";
  }
  for (const mark of marks) {
    if (overlap(mark, box) === 0) continue;
    if (mark.kind === "image") return "picture";
    if (mark.isCurved === true || (mark.kind === "fill" && mark.shapes === undefined)) return "curve";
  }
  return undefined;
}

/** One group of touching curved fills, with the family that holds it (`undefined`: none does). */
interface CurvedGroup {
  group: FigureMark[];
  family: CurveFamily | undefined;
}

/** The curved fills over `box`, the strokes near them and the runs over them: what `curvedGroups` compares. */
function curvedInputs(box: Box, marks: readonly FigureMark[], runs: readonly FigureRun[]) {
  const curved = marks.filter((mark) => mark.hasCurves === true && overlap(mark, box) > 0);
  const reach = curved.length === 0 ? box : union(curved);
  const strokes: Segment[] = marks.flatMap((mark) =>
    mark.line !== undefined && near(mark, reach, TOUCH_PT) ? [mark.line] : [],
  );
  // A run off the fills' reach lies in none of their pieces (`./families/rectangle-facts.ts#piecesHoldingText`).
  const centres = runs
    .map(runCentre)
    .filter(({ x, y }) => x >= reach.xMin && x <= reach.xMax && y >= reach.yMin && y <= reach.yMax);
  return { curved, strokes, centres };
}

/** Each group of touching curved fills over `box` with its family, computed once per figure, after its other refusals
 *  (`findVectorFigures` bounds the work first). */
function curvedGroups({ curved, strokes, centres }: ReturnType<typeof curvedInputs>): CurvedGroup[] {
  const groups = groupsOf(curved, (mark) => mark, TOUCH_PT);
  const boxes = groups.map((group) => union(group));
  return groups.map((group) => ({
    group,
    family: curveFamilyOf(curveFactsOf(group, strokes, centres, boxes)),
  }));
}

/** The curved fills whose family reads its words piece by piece (`CurveFamily.readsByPiece`): each one a reading frame,
 *  as a chart's closed frame is (`./figure-svg.ts#figureWords`). */
const pieceFrames = (curved: readonly CurvedGroup[]): Box[] =>
  curved.flatMap(({ group, family }) => (family?.readsByPiece === true ? group : []));

/** The vector figures of one page, in no order. Every run whose centre lies in a figure is drawn by it. `grids`: the
 *  lines of the page's detected tables, whose shaded cells are never a chart's ink (`./figure-frames.ts`). `lostTexts`:
 *  where a filled rectangle holds a text nobody sees (`./pdf-vector-figures.ts#pageVectorFigures`). */
export function findVectorFigures<R extends FigureRun>(
  runs: readonly R[],
  marks: readonly FigureMark[],
  page: { width: number; height: number },
  grids: readonly CellGrid[] = [],
  lostTexts: readonly { x: number; y: number }[] = [],
): VectorFigure<R>[] {
  const inked = runs.filter((run) => run.text.trim() !== "");
  const pageBox = { xMin: 0, xMax: page.width, yMin: 0, yMax: page.height };
  // WRITTEN LIMIT (17/12/2026, 11-Brochure-Deux-Colonnes p1): a bar chart with no closed frame whose every label is
  // turned (years at 90°, the axis title at 90°) seeds no figure, since only upright labels seed one; its bars are lost
  // and its labels stay loose paragraphs. Seeding from turned labels would not save it: its y axis (380 to 600) rises
  // through a paragraph (baseline 586), whose centre lies in the axes' box, and that paragraph refuses the figure
  // (« content »). Drawing it needs a figure box that leaves a crossing paragraph out: not done.
  const declared = inked.filter(
    (run) =>
      run.isLabel && !run.isRotated && run.y > MARGIN_SHARE * page.height && run.y < (1 - MARGIN_SHARE) * page.height,
  );
  if (declared.length === 0 || declared.length > MAX_ARTIFACT_RUNS) return [];
  const drawable = marks.filter((mark) => mark.kind !== "image" && mark.xMax - mark.xMin <= 0.9 * page.width);
  const found: Found[] = [];
  const frames = closedFrames(drawable);
  const placed = placeRuns(inked);
  const notLabels = inked.filter((run) => !run.isLabel);
  const linesOf = (runs: readonly FigureRun[]): number => new Set(runs.map((run) => Math.round(run.y))).size;
  const holdsParagraph = (frame: Box): boolean => {
    const inside = notLabels.filter((run) => centreIn(runBox(run), frame));
    const long = inside.filter((run) => run.prose === "long");
    return linesOf(inside) >= FRAME_PARAGRAPH_LINES || linesOf(long) >= FRAME_LONG_LINES;
  };
  const centres = [...inked.map((run) => ({ x: run.x + run.width / 2, y: run.y + 0.28 * run.fontSize })), ...lostTexts];
  const hasChartInk = chartInkOver(marks, grids, centres, lostTexts);
  let pairs = 0;
  for (const group of groupsOf(declared, runBox, ART_GAP_PT)) {
    const text = union(group.map(runBox));
    const ink = drawable.filter((mark) => near(mark, text, INK_NEAR_PT));
    if (ink.length < 2 || ink.length > MAX_REGION_MARKS) continue;
    const candidate = union([text, ...ink]);
    const region = drawable.filter((mark) => near(mark, candidate, TOUCH_PT));
    if (region.length > MAX_REGION_MARKS) continue;
    pairs += region.length * region.length;
    if (pairs > MAX_PAGE_PAIRS) return [];
    const confirmed = inkFigures(region, inked, placed, { frames, hasChartInk, centres }).filter(
      (box) => overlap(box, candidate) > 0,
    );
    const covered = confirmed.reduce((sum, box) => sum + overlap(box, candidate), 0);
    if (covered < CONCORD_SHARE * area(candidate)) continue;
    // A CLOSED FRAME the ink touches bounds the figure (`./figure-frames.ts`): the labels chained beyond it stay text.
    const inkArea = area(union(confirmed));
    const touched = frames.filter(
      (frame) =>
        confirmed.some((box) => overlap(frame, box) > 0) &&
        (area(frame) <= FRAME_PROSE_RATIO * inkArea ||
          (area(frame) <= FRAME_MAX_RATIO * inkArea && !holdsParagraph(frame))),
    );
    const box = union(touched.length > 0 ? [...touched, ...confirmed] : [candidate, ...confirmed]);
    found.push({ box, frames: touched });
  }
  // Boxes that overlap are one figure; a merged box is judged again.
  const merged = groupsOf(found, (entry) => entry.box, 0).map((entries) => ({
    box: union(entries.map((entry) => entry.box)),
    frames: entries.flatMap((entry) => entry.frames),
  }));
  const figures: VectorFigure<R>[] = [];
  for (const entry of merged) {
    if (refusal(entry, inked, marks, pageBox, hasChartInk) !== undefined) continue;
    // The curved groups' comparisons count against the page's pairs, as the regions' do; past the bound, this figure
    // is refused, not the page's others (review and counter-review of 14/12/2026: 4 400 discs and 8 000 strokes in a
    // frame took a second).
    const inputs = curvedInputs(entry.box, marks, inked);
    const work = inputs.curved.length * (inputs.curved.length + inputs.strokes.length + inputs.centres.length);
    const isBounded = inputs.curved.length <= MAX_REGION_MARKS && inputs.strokes.length <= MAX_REGION_MARKS;
    if (!isBounded || pairs + work > MAX_PAGE_PAIRS) continue;
    pairs += work;
    // Curved fills are drawn only when a family holds each group of them that touch (`./families/`): a logo or a
    // watermark drawn in curves is no chart's ink (38-SOP p1, the « WITHDRAWN » watermark swallowed the page once).
    const curved = curvedGroups(inputs);
    if (curved.some(({ family }) => family === undefined)) continue;
    const drawn = drawable.filter((mark) => centreIn(mark, entry.box));
    if (drawn.length > MAX_FIGURE_PATHS || pointsOf(drawn) > MAX_FIGURE_POINTS) continue;
    const runsIn = inked.filter((run) => centreIn(runBox(run), entry.box));
    const frames = [...new Set(entry.frames), ...pieceFrames(curved)];
    figures.push({ box: entry.box, runs: runsIn, marks: drawn, frames });
  }
  return figures;
}

/** The points a figure's picture draws: each fill's subpath points, each stroke's two ends. */
function pointsOf(marks: readonly FigureMark[]): number {
  let points = 0;
  for (const mark of marks) {
    points += mark.line === undefined ? 0 : 2;
    for (const shape of mark.shapes ?? []) points += shape.length;
  }
  return points;
}
