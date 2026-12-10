/** WHETHER A DOCUMENT IS AN ARTICLE (owner's rule, 08/12/2026): most of its words stand in columns of prose. Judged on
 *  the whole document, never on one page: a front page, a page of pictures or a short last page is carried by the
 *  others.
 *  A column line is an article's when the column on each side of it is prose: its median line fills three quarters of
 *  its width (`./pdf-page-columns.ts#isProse`) AND is ten font sizes long. The side is the NEIGHBOURING column, up to
 *  the next line at that height, not everything up to the page's edge.
 *  Tried then dropped (08/12/2026): the side measured to the page's edge (a three-column journal: 28 % for 88 %); the
 *  fill alone (an invoice's quantities and unit prices fill their own width: 51 % for 0 %); a verdict per page (a front
 *  page under its masthead falls to 58 %); blocks cut where the set of lines changes (a page in nine pieces).
 *  Decides: the share and the verdict. NOT here: the lines (`columns/page-columns.ts`), what an article changes
 *  (`extractor/pdf-row-zones.ts#documentZones`).
 *  PURE: no I/O, no clock, no randomness. */

import { isProse } from "./pdf-page-columns";
import { SAME_ROW_PT } from "./rules";
import type { ColumnLine } from "./page-columns";
import type { PdfSourcePage } from "../extractor/pdf-source";

type Run = PdfSourcePage["runs"][number];

/** A page as the verdict reads it: its runs and its column lines. */
export interface VerdictPage {
  runs: readonly Run[];
  columns: readonly Pick<ColumnLine, "x" | "top" | "bottom">[];
}

/** Starting value to calibrate: a document is an article from this share of its words in columns of prose. Measured
 *  08/12/2026 on 105 documents: five at 55 to 94 % (two journals at 71 and 84 %, two dense leaflets, a press file),
 *  one hundred at 24 % and under (a catalogue 13 %, an invoice, CVs, a register, annual reports 0 %); nothing between
 *  24 and 55 %. The value is the middle of that gap. */
export const ARTICLE_SHARE = 0.4;
/** Starting value to calibrate: the median line of a column of prose is this many font sizes long. The journals'
 *  columns: 16; an invoice's unit prices: 2 to 5. */
const MIN_PROSE_EM = 10;
/** Starting value to calibrate: two lines this close in x stand in one gutter (a line found in pieces). */
const SAME_GUTTER_PT = 8;

/** Whether the median line of some runs is `MIN_PROSE_EM` font sizes long. */
function isLong(runs: readonly Run[]): boolean {
  const lines = new Map<number, { start: number; end: number; size: number }>();
  for (const run of runs) {
    const key = Math.round(run.y / SAME_ROW_PT);
    const line = lines.get(key);
    if (line === undefined) lines.set(key, { start: run.x, end: run.x + run.width, size: run.fontSize });
    else {
      line.start = Math.min(line.start, run.x);
      line.end = Math.max(line.end, run.x + run.width);
    }
  }
  const lengths = [...lines.values()].map((line) => (line.end - line.start) / line.size).sort((a, b) => a - b);
  return lengths.length > 0 && lengths[lengths.length >> 1]! >= MIN_PROSE_EM;
}

/** Whether some runs are a column of prose: full lines (`isProse`, to the line at `x` they stand left of), long. */
export const isProseColumn = (runs: readonly Run[], x?: number): boolean => isProse(runs, x) && isLong(runs);

/** The runs of a page that stand in a column of prose beside a line whose other side is one too. */
function proseRuns(page: VerdictPage): Set<Run> {
  const runs = page.runs.filter((run) => !run.isRotated && run.text.trim() !== "");
  const found = new Set<Run>();
  for (const line of page.columns) {
    let before = Number.NEGATIVE_INFINITY;
    let after = Number.POSITIVE_INFINITY;
    for (const other of page.columns) {
      if (other.top <= line.bottom || other.bottom >= line.top) continue;
      if (other.x < line.x - SAME_GUTTER_PT) before = Math.max(before, other.x);
      if (other.x > line.x + SAME_GUTTER_PT) after = Math.min(after, other.x);
    }
    const within = runs.filter((run) => run.y <= line.top && run.y >= line.bottom);
    const left = within.filter((run) => run.x + run.width <= line.x && run.x >= before);
    const right = within.filter((run) => run.x >= line.x && run.x + run.width <= after);
    if (!isProseColumn(left, line.x) || !isProseColumn(right)) continue;
    for (const run of left) found.add(run);
    for (const run of right) found.add(run);
  }
  return found;
}

const wordsOf = (run: Run): number => run.text.split(/\s+/).filter((word) => word !== "").length;

/** The share of a document's words that stand in columns of prose; 0 for a document without a word. */
export function articleShare(pages: readonly VerdictPage[]): number {
  let total = 0;
  let inProse = 0;
  for (const page of pages) {
    const prose = proseRuns(page);
    for (const run of page.runs) {
      if (run.isRotated) continue;
      const words = wordsOf(run);
      total += words;
      if (prose.has(run)) inProse += words;
    }
  }
  return total === 0 ? 0 : inProse / total;
}

/** Whether a document is an article. */
export function isArticleDocument(pages: readonly VerdictPage[]): boolean {
  return articleShare(pages) >= ARTICLE_SHARE;
}
