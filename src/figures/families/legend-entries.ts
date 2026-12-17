/** FAMILY « LEGEND ENTRY »: a chart's legend line, as long as a sentence, right after its colour swatch. A chart's own
 *  frame refuses the chart when it holds two lines of prose (`../vector-figures.ts#inkFigures`); 55-PA p19's legend
 *  holds two entries of twelve words each (« Open Requests that are Beyond Legislated Timelines as of March 31, 2022 »),
 *  so the bar chart was lost and its labels came out as loose paragraphs (owner, 17/12/2026: « Il faut dessiner le
 *  graphique ! »). Two readings must agree: the swatch's place (a small fill right before the line, on its middle) and its
 *  paint (the colour of another mark of the chart: its series).
 *  What it must not take: a sentence after a square bullet, whose colour paints no series of the chart.
 *  Decides: the facts of one run and the condition of this family. Called by: `../vector-figures.ts`. Pure. */
import type { LegendFamily } from "./index";

/** A run as the legend reads it. */
export interface LegendRun {
  readonly x: number;
  readonly y: number;
  readonly fontSize: number;
}

/** A mark as the legend reads it: a fill's or a stroke's colour. */
export interface LegendMark {
  readonly kind: "fill" | "stroke" | "image";
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly color?: string;
}

/** What is measured on one run and the swatch before it. `undefined` swatch facts when no fill stands on its middle line
 *  within `SEARCH_EM` before it. */
export interface LegendFacts {
  /** From the swatch's right side to the run's left, in the run's size. */
  readonly gapEm: number;
  readonly heightEm: number;
  readonly widthEm: number;
  /** Another mark of the region paints the swatch's colour (fill or stroke): a series of the chart. */
  readonly paintsASeries: boolean;
}

/** How far before a run a swatch is looked for, in its size. */
const SEARCH_EM = 2;
/** A run's middle line, over its baseline, in its size (`../vector-figures.ts`'s run centres). */
const MIDDLE_EM = 0.28;

/** The facts of `run` and the nearest fill before it whose middle line is the run's, among `marks`. */
export function legendFactsOf(run: LegendRun, marks: readonly LegendMark[]): LegendFacts | undefined {
  const middle = run.y + MIDDLE_EM * run.fontSize;
  let swatch: LegendMark | undefined;
  for (const mark of marks) {
    if (mark.kind !== "fill" || mark.color === undefined) continue;
    if (mark.yMin > middle || mark.yMax < middle) continue;
    const gap = run.x - mark.xMax;
    if (gap < 0 || gap > SEARCH_EM * run.fontSize) continue;
    if (swatch === undefined || mark.xMax > swatch.xMax) swatch = mark;
  }
  if (swatch === undefined) return undefined;
  const colour = swatch.color;
  return {
    gapEm: (run.x - swatch.xMax) / run.fontSize,
    heightEm: (swatch.yMax - swatch.yMin) / run.fontSize,
    widthEm: (swatch.xMax - swatch.xMin) / run.fontSize,
    paintsASeries: marks.some((mark) => mark !== swatch && mark.kind !== "image" && mark.color === colour),
  };
}

/** Starting values to calibrate, measured on 17/12/2026 on the legends of 55-PA p14, p15, p19 (9 swatches): gaps 0.23 to
 *  0.24 em; heights 0.50 to 0.55 em; widths 0.55 em (squares) to 2.13 em (p14's bars). A body line's square bullet stands
 *  0.5 to 2 em before its words, at the size of a letter; its colour is told apart by the series. */
const MAX_GAP_EM = 0.6;
const MAX_HEIGHT_EM = 1;
const MAX_WIDTH_EM = 3;

export const LEGEND_ENTRY: LegendFamily = {
  name: "legend entry",
  applies: (facts) =>
    facts.gapEm <= MAX_GAP_EM &&
    facts.heightEm <= MAX_HEIGHT_EM &&
    facts.widthEm <= MAX_WIDTH_EM &&
    facts.paintsASeries,
  specimens: [
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 19,
      alt: "Number of open requests outstanding by reporting period",
      gone: "6 000",
      date: "2026-12-17",
      why: "two legend entries of twelve words read as prose: the bar chart lost, its labels loose paragraphs",
    },
  ],
};
