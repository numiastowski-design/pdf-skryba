/** VERTICAL LINES NO TEXT CROSSES: WHAT IS LEFT OF A LINE IS LEFT, WHAT IS RIGHT IS RIGHT (01/12/2026, the owner:
 *  « on voit bien qu'il y a grosso modo 2 cols, gauche et droite. ce grosso modo doit suffire », then « on pourrait
 *  tenter 2 lignes, 3 lignes, 4 lignes »). A welcome booklet's page holds two columns of justified prose; a festival
 *  booklet's portrait pages three and four narrow columns. The reader found their gutters, then refused them over
 *  details: justification cuts a line word by word, so its words-per-fragment prose test failed, and the stretched word
 *  gaps of a justified list aligned into more « gutters ».
 *
 *  A line is placed where the white really is (`layout/gutter.ts#findGutters`: every vertical band free of text between
 *  two text edges), never at a fixed fraction of the page: columns are not equal. It is kept when NO text run crosses it
 *  — every run counted, long ones included: the false gutters of a justified list are each crossed by the lines
 *  justification did not stretch (14, 9 and 7 runs on the witness page; the true gutter by none) — inside the zone where
 *  both its sides hold text: a full-width title above or below crosses it freely. A band narrower than a column
 *  (`MIN_COLUMN_PT`, its own threshold) is no column: the word gaps a justified column happens to align, the loose
 *  fragments at a page's edge; its line goes. No guard for label / value forms (the owner: « pas grave »): such a form
 *  without borders comes out in columns, labels then values.
 *  NOT here: what the page does with the lines (`pdf-page-stages.ts`).
 *  Called by: `pdf-page-stages.ts`. */

import { findGutters, MIN_COLUMN_PT } from "../layout/gutter";
import type { PdfTextRun } from "./pdf-source";

const inked = (runs: readonly PdfTextRun[]): PdfTextRun[] => runs.filter((run) => run.text.trim() !== "");

const centreOf = (run: PdfTextRun): number => run.x + run.width / 2;

const crosses = (run: PdfTextRun, x: number): boolean => run.x < x && run.x + run.width > x;

/** Whether no run crosses `x` inside the heights where both its sides hold text. */
const isClean = (runs: readonly PdfTextRun[], x: number): boolean => {
  const sides = runs.filter((run) => !crosses(run, x));
  const left = sides.filter((run) => centreOf(run) < x);
  const right = sides.filter((run) => centreOf(run) >= x);
  if (left.length === 0 || right.length === 0) return false;
  const bottom = Math.max(Math.min(...left.map((run) => run.y)), Math.min(...right.map((run) => run.y)));
  const top = Math.min(Math.max(...left.map((run) => run.y)), Math.max(...right.map((run) => run.y)));
  if (bottom > top) return false;
  return !runs.some((run) => crosses(run, x) && run.y >= bottom && run.y <= top);
};

/** The width the text of a band takes, from its leftmost to its rightmost run. */
const bandSpan = (runs: readonly PdfTextRun[], from: number, to: number): number => {
  const band = runs.filter((run) => centreOf(run) > from && centreOf(run) < to);
  if (band.length === 0) return 0;
  return Math.max(...band.map((run) => run.x + run.width)) - Math.min(...band.map((run) => run.x));
};

/** The lines left once every band is at least a column wide: the narrowest band goes first, merged with its neighbour
 *  by dropping the line on its narrower side. */
const withoutNarrowBands = (runs: readonly PdfTextRun[], lines: readonly number[]): number[] => {
  const kept = [...lines];
  for (;;) {
    const edges = [Number.NEGATIVE_INFINITY, ...kept, Number.POSITIVE_INFINITY];
    const spans = edges.slice(1).map((to, band) => bandSpan(runs, edges[band]!, to));
    const narrowest = spans.reduce((best, span, band) => (span < spans[best]! ? band : best), 0);
    if (kept.length === 0 || spans[narrowest]! >= MIN_COLUMN_PT) return kept;
    // Band `narrowest` lies between line `narrowest - 1` and line `narrowest`; at an edge only one line borders it.
    const leftLine = narrowest - 1;
    const rightLine = narrowest;
    const dropped =
      leftLine < 0
        ? rightLine
        : rightLine >= kept.length
          ? leftLine
          : (spans[narrowest - 1] ?? 0) <= (spans[narrowest + 1] ?? 0)
            ? leftLine
            : rightLine;
    kept.splice(dropped, 1);
  }
};

/** The vertical lines that split the page into columns, left to right; none on a page of one column. */
export function findPageSplits(pageRuns: readonly PdfTextRun[]): number[] {
  const runs = inked(pageRuns);
  const clean = findGutters(runs)
    .map((gutter) => gutter.x)
    .filter((x) => isClean(runs, x))
    .sort((a, b) => a - b);
  return withoutNarrowBands(runs, clean);
}
