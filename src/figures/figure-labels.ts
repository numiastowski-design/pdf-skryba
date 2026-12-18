/**
 * Which runs of a page read as a FIGURE'S LABELS (title, axis, values, legend of a chart) by their geometry alone. It
 * replaces Word's `/Artifact` marks in the first reading of `./vector-figures.ts` (owner, 09/12/2026: nothing the PDF
 * declares reaches what we publish; the marks only TEACH, `tools/marker-truth.ts`).
 *
 * A label is a short upright run (under `PROSE_WORDS` words, its stretch of the line too: `stretchWords`, 14/12/2026)
 * that is none of these:
 *  - the first or last line of a paragraph: right above or below a prose line of its size, overlapping it;
 *  - text in a shaded cell: inside a filled shape at most `CELL_HEIGHT_EM` of its size high;
 *  - text in a table our detector built, unless that table holds a chart's ink (an oblique stroke, or a filled shape
 *    taller than a cell): a line chart's gridlines make a « table ».
 *
 * Learnt against the teacher on 120 PDFs (09/12/2026; the 9 charts the marks gave, by the runs each takes):
 *  - short and upright only: 84 % of the teacher's runs, 10 010 runs too many (tables with shaded cells);
 *  - and outside every detected table: 471 too many, 4 charts lost to the gridline « tables »;
 *  - and outside every filled shape: 173 too many, the charts' own background boxes lost 2 more;
 *  - the three rules above: 7 charts of 9 with the teacher's runs, 43 runs more (the titles and legends of 2 charts the
 *    teacher's box stopped short of, and 2 figures the marks did not give: a line chart Word left untagged, 06 p102,
 *    and a flow diagram of an untagged PDF, 49 p8), no table taken.
 * Missed, a written limit: a chart titled with twelve words or more reads as prose; its frame lets it back in when the
 * frame holds a chart's ink (`./vector-figures.ts`), not on 06 p88 (horizontal bars).
 * Pure: no PDF, no IR.
 */
import { computeMaximum, computeMinimum } from "../util";
import { itemsBetween } from "../util";
import { CELL_HEIGHT_EM, chartInkOver, type CellGrid } from "./figure-frames";
import type { Box, FigureMark } from "./vector-figures";

/** A text run as the label rule reads it. */
export interface LabelRun {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  isRotated: boolean;
}

/** Words from which a run reads as prose: the figure rule's own. */
const PROSE_WORDS = 12;
/** How far, in the run's size, a prose line stands from the short line it carries. Starting value to calibrate. */
const PROSE_PITCH_EM = 1.6;
/** A shape this share of the page or larger is a background, never a cell. */
const BACKGROUND_SHARE = 0.25;

const wordsOf = (run: LabelRun): number => run.text.trim().split(/\s+/u).length;

/** Two runs of one line closer than this share of their size are one stretch of text (a space is about 0.25 em); a
 *  chart's labels on one axis stand a word or more apart. Starting value to calibrate: 19-pmogo p10's sentence came in
 *  eight runs 0.01 to 0.23 em apart; 06 p63's axis labels stand 1.0 em apart. */
const STRETCH_GAP_EM = 0.5;
/** Two runs closer in height than this share of their size stand on one line. */
const LINE_EM = 0.2;
/** Two runs whose glyphs touch (under this share of their size) are one word cut in two (« c » + « ontrôle »). */
const WORD_GAP_EM = 0.1;

/** The words of the stretch of text each run belongs to: the runs of its line that follow one another closer than
 *  `STRETCH_GAP_EM`, at its size. Our reader cuts a line into several runs (19-pmogo p10, a sentence in eight runs of 1
 *  to 4 words): a run is prose when its stretch is. */
function stretchWords<R extends LabelRun>(runs: readonly R[]): Map<R, number> {
  const words = new Map<R, number>();
  // The lines first, within `LINE_EM` of their first run's height, then each line from left to right: sorted on the
  // exact height, runs a hundredth of a point apart would interleave and break their stretch (review of 14/12/2026).
  const lines: R[][] = [];
  for (const run of [...runs].sort((a, b) => b.y - a.y)) {
    const line = lines[lines.length - 1];
    if (line !== undefined && Math.abs(line[0]!.y - run.y) < LINE_EM * run.fontSize) line.push(run);
    else lines.push([run]);
  }
  for (const line of lines) line.sort((a, b) => a.x - b.x);
  const sorted = lines.flat();
  let stretch: R[] = [];
  const close = (): void => {
    let text = "";
    stretch.forEach((run, index) => {
      const before = stretch[index - 1];
      const glued = before !== undefined && run.x - (before.x + before.width) < WORD_GAP_EM * run.fontSize;
      text += (index === 0 || glued ? "" : " ") + run.text.trim();
    });
    const count = text.trim().split(/\s+/u).length;
    for (const run of stretch) words.set(run, Math.max(count, wordsOf(run)));
    stretch = [];
  };
  for (const run of sorted) {
    const before = stretch[stretch.length - 1];
    const follows =
      before !== undefined &&
      Math.abs(before.y - run.y) < LINE_EM * run.fontSize &&
      Math.abs(before.fontSize - run.fontSize) < 0.5 &&
      run.x - (before.x + before.width) < STRETCH_GAP_EM * run.fontSize &&
      run.x >= before.x;
    if (!follows && stretch.length > 0) close();
    stretch.push(run);
  }
  if (stretch.length > 0) close();
  return words;
}
/** The run's centre: its middle across, and 0.28 of its size above its baseline (`figureLabels` windows on it too). */
const centreIn = (run: LabelRun, box: Box): boolean => {
  const x = run.x + run.width / 2;
  const y = run.y + 0.28 * run.fontSize;
  return x >= box.xMin && x <= box.xMax && y >= box.yMin && y <= box.yMax;
};

/** The boxes of the filled shapes, each subpath apart (Word paints a row of cells in one fill), backgrounds left out. */
function fillBoxesOf(marks: readonly FigureMark[], page: { width: number; height: number }): Box[] {
  const boxes: Box[] = [];
  for (const mark of marks) {
    if (mark.kind !== "fill") continue;
    const shapes = mark.shapes?.filter((shape) => shape.length > 0) ?? [];
    if (shapes.length === 0) boxes.push({ xMin: mark.xMin, xMax: mark.xMax, yMin: mark.yMin, yMax: mark.yMax });
    for (const shape of shapes)
      boxes.push({
        xMin: computeMinimum(shape, (point) => point.x),
        xMax: computeMaximum(shape, (point) => point.x),
        yMin: computeMinimum(shape, (point) => point.y),
        yMax: computeMaximum(shape, (point) => point.y),
      });
  }
  return boxes
    .filter((box) => (box.xMax - box.xMin) * (box.yMax - box.yMin) < BACKGROUND_SHARE * page.width * page.height)
    .sort((a, b) => a.yMin - b.yMin);
}

/** How a run reads as prose: `long`, a stretch of twelve words or more (`stretchWords`); `edge`, a line right above or
 *  below such a stretch at its size, overlapping it (the first or last line of a paragraph); `undefined`, no prose. */
export type ProseKind = "long" | "edge";

function proseReading<R extends LabelRun>(runs: readonly R[]): (run: R) => ProseKind | undefined {
  const stretches = stretchWords(runs.filter((run) => !run.isRotated && run.text.trim() !== ""));
  const isLong = (run: R): boolean => (stretches.get(run) ?? wordsOf(run)) >= PROSE_WORDS;
  const prose = runs.filter(isLong).sort((a, b) => a.y - b.y);
  const isBesideProse = (run: R): boolean =>
    itemsBetween(
      prose,
      run.y - PROSE_PITCH_EM * run.fontSize,
      run.y + PROSE_PITCH_EM * run.fontSize,
      (other) => other.y,
    ).some(
      (other) =>
        other !== run &&
        Math.abs(other.fontSize - run.fontSize) < 0.5 &&
        Math.abs(other.y - run.y) <= PROSE_PITCH_EM * run.fontSize &&
        other.x < run.x + run.width &&
        run.x < other.x + other.width,
    );
  return (run) => (isLong(run) ? "long" : isBesideProse(run) ? "edge" : undefined);
}

/** The runs of a page that read as prose (`proseReading`), each with its kind: a figure's labels never grow through an
 *  edge line, and an ink group reaching a long stretch is no figure's (`./vector-figures.ts#labelsOf`; 19-pmogo p10,
 *  14/12/2026: the diagram took the sentence above it, cut in eight short runs). */
export function proseRuns<R extends LabelRun>(runs: readonly R[]): Map<R, ProseKind> {
  const proseOf = proseReading(runs);
  const prose = new Map<R, ProseKind>();
  for (const run of runs) {
    const kind = run.isRotated || run.text.trim() === "" ? undefined : proseOf(run);
    if (kind !== undefined) prose.set(run, kind);
  }
  return prose;
}

/** The runs of a page that read as a figure's labels. `tables`: the outer boxes of the tables the page's detector built;
 *  `grids`: their lines, whose shaded cells are never a chart's ink (`./figure-frames.ts`); `lostTexts`, as in
 *  `./vector-figures.ts`. */
export function figureLabels<R extends LabelRun>(
  runs: readonly R[],
  marks: readonly FigureMark[],
  tables: readonly Box[],
  page: { width: number; height: number },
  grids: readonly CellGrid[] = [],
  lostTexts: readonly { x: number; y: number }[] = [],
): Set<R> {
  // Each run looks at its neighbours only: the prose lines and the cells sorted by height (review of 10/12/2026).
  const fills = fillBoxesOf(marks, page);
  const proseOf = proseReading(runs);
  const centres = runs.map((run) => ({ x: run.x + run.width / 2, y: run.y + 0.28 * run.fontSize }));
  const hasChartInk = chartInkOver(marks, grids, centres, lostTexts);
  const labels = new Set<R>();
  for (const run of runs) {
    if (run.isRotated || run.text.trim() === "" || proseOf(run) !== undefined) continue;
    const centreY = run.y + 0.28 * run.fontSize;
    const cells = itemsBetween(fills, centreY - CELL_HEIGHT_EM * run.fontSize, centreY, (fill) => fill.yMin);
    if (cells.some((fill) => fill.yMax - fill.yMin <= CELL_HEIGHT_EM * run.fontSize && centreIn(run, fill))) continue;
    if (tables.some((table) => centreIn(run, table) && !hasChartInk(table, run.fontSize))) continue;
    labels.add(run);
  }
  return labels;
}
