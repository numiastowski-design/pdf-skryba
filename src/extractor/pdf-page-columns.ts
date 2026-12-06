/** The columns of each page of a PDF, from our reader's output: the text runs, the visible marks of the page's one walk
 *  (`./pdf-table-detector.ts#walkPage`) and the table regions it found, handed to the geometry (`layout/page-columns.ts`).
 *  Decides: what a text run's box is for the columns, and which box a table region is (its outer boundaries, as the
 *  detector gives them: no growth, no correction).
 *  Written limit: the page starts at x = 0 (`PdfSourcePage` carries no left edge), so a CropBox shifted in x cuts the
 *  content on the right and the rule abstains there.
 *  NOT here: the column rules (`layout/page-columns.ts`), the reading of a page on its zones (`pdf-bands.ts`), which
 *  `pdf.ts` asks for with the zones made here. */

import { zoneTree, type RowsMeet } from "./pdf-zone-tree";
import {
  findPageColumns,
  type ColumnBox,
  type ColumnLine,
  type ColumnText,
  type PageColumns,
} from "../layout/page-columns";
import type { DeclaredZone } from "./pdf-bands";
import { detectPdfPageSignals, type PdfPageSignals } from "./pdf-table-detector";
import { readPdfSource, type PdfSourcePage } from "./pdf-source";

/** A run's box, from its baseline: the share of the font size below and above it. Starting values, those of the
 *  drawings (04/12/2026): a Latin font's descender and cap height. */
const DESCENT_EM = 0.22;
const ASCENT_EM = 0.78;

/** Float noise between two runs drawn end to end on one baseline (`11-pmogo` p6: « d » ends at 462.29, « ’ » starts at
 *  462.34). Not a word gap: a word gap is a space character, or a white the page leaves empty. */
const TOUCH_PT = 0.5;

/** One run as a column box. */
const boxOf = (run: PdfSourcePage["runs"][number]): ColumnText => ({
  xMin: run.x,
  xMax: run.x + run.width,
  yMin: run.y - DESCENT_EM * run.fontSize,
  yMax: run.y + ASCENT_EM * run.fontSize,
  baseline: run.y,
  fontSize: run.fontSize,
});

/** The text of a page as column boxes: rotated and blank runs left out (they do not shape a column). */
function textBoxes(page: PdfSourcePage): ColumnText[] {
  return page.runs.filter((run) => !run.isRotated && run.text.trim() !== "").map(boxOf);
}

/** The joints of the text lines: between two runs of one baseline that touch, or that a single space run joins, the
 *  box that closes the gap (06/12/2026, with the owner: a column never passes between two words of a line; `11-pmogo`
 *  p6 had a line through « livrables␣qui » once the space run was dropped, and through « d » | « ’obtenir », touching).
 *  A space run joins whatever its width (justification stretches it); a white with no character in it, or a run of
 *  several blanks (a tab drawn as spaces), keeps the pieces apart. The joints only block: the runs stay the text boxes,
 *  so the line whites and the font size the corridors are measured on do not move. Tried then dropped: merging the
 *  runs of a line into one text box, which cut the line whites' sample per line and raised their median (`06-sshrcs`
 *  p56: 4.4 → 9.5 pt), removing the corridors beside an icon. */
function lineJoints(page: PdfSourcePage): ColumnBox[] {
  const runs = page.runs.filter((run) => !run.isRotated && run.text !== "").sort((a, b) => b.y - a.y || a.x - b.x);
  const joints: ColumnBox[] = [];
  let last: ColumnText | undefined; // the last text run of the current line
  let reach = -Infinity; // how far right the line runs on from `last`: its end, or the end of a single space after it
  for (const run of runs) {
    const box = boxOf(run);
    const sameLine = last !== undefined && Math.abs(run.y - last.baseline) <= TOUCH_PT;
    const continues = sameLine && run.x <= reach + TOUCH_PT;
    if (run.text.trim() === "") {
      // A single space carries the line on; anything else blank (a tab drawn as spaces) ends its reach.
      reach = continues && run.text === " " ? Math.max(reach, box.xMax) : -Infinity;
      continue;
    }
    if (continues) {
      joints.push({
        xMin: Math.min(last!.xMax, run.x) - TOUCH_PT,
        xMax: Math.max(last!.xMax, run.x) + TOUCH_PT,
        yMin: Math.max(last!.yMin, box.yMin),
        yMax: Math.min(last!.yMax, box.yMax),
      });
    }
    last = box;
    reach = box.xMax;
  }
  return joints;
}

/** The table regions the detector found on a page, as boxes, exactly as given: a grid's boundaries are already in
 *  default user space (y upwards), the space of the text runs and of the marks. Tried then dropped: reading the row
 *  boundaries from the page's top, which put each region at the mirrored height, over another table or over prose
 *  (`pdf-page-columns.fixtures.test.ts`). */
export function tableBoxes(signals: PdfPageSignals, pageIndex: number): ColumnBox[] {
  return signals.grids
    .filter((grid) => grid.pageIndex === pageIndex)
    .flatMap((grid) => grid.regions ?? (grid.grid === undefined ? [] : [{ grid: grid.grid }]))
    .flatMap(({ grid }) => {
      if (grid.colBoundaries.length === 0 || grid.rowBoundaries.length === 0) return [];
      let xMin = Infinity;
      let xMax = -Infinity;
      let yMin = Infinity;
      let yMax = -Infinity;
      for (const x of grid.colBoundaries) {
        xMin = Math.min(xMin, x);
        xMax = Math.max(xMax, x);
      }
      for (const row of grid.rowBoundaries) {
        yMin = Math.min(yMin, row);
        yMax = Math.max(yMax, row);
      }
      return [{ xMin, xMax, yMin, yMax }];
    });
}

/** The columns of one page of an already-read document. */
export function pageColumnsOf(page: PdfSourcePage, pageIndex: number, signals: PdfPageSignals): PageColumns {
  if (signals.visibleOverflowPages.has(pageIndex)) return { corridors: [], columns: [] };
  const bottom = page.bottom ?? 0;
  return findPageColumns({
    page: { xMin: 0, xMax: page.width, yMin: bottom, yMax: bottom + page.height },
    texts: textBoxes(page),
    marks: signals.visibleByPage.get(pageIndex) ?? [],
    tables: tableBoxes(signals, pageIndex),
    joints: lineJoints(page),
  });
}

/** The column zones of a page, for the band reading (`pdf-bands.ts#readingZones`): a tree (`./pdf-zone-tree.ts`). */
export function declaredZones(columns: readonly ColumnLine[], rowsMeet?: RowsMeet): DeclaredZone[] {
  return zoneTree(columns, rowsMeet);
}

/** Starting value to calibrate: two baselines this close are one row. */
const SAME_ROW_PT = 1;
/** Starting value to calibrate: the share of the right side's baselines that meet one on the left for the two sides to
 *  share their rows. */
const SHARED_ROWS = 0.5;

/** Starting value to calibrate: a side whose lines reach this share of its width, in the median, is prose. Measured
 *  06/12/2026: the newspaper's sidebar 0.90, invoice 15's labels 0.46. */
const PROSE_FILL = 0.75;

/** Whether the text on the two sides of a line, over its height, stands in ROWS: half the baselines on its right meet
 *  one on its left, and the left is not prose. Invoice 15: every value beside its label, the labels short. The
 *  newspaper's sidebar and article share every baseline (one baseline grid for the page), but the sidebar's lines fill
 *  their column: two texts side by side, not rows. */
export function rowsMeet(page: PdfSourcePage): RowsMeet {
  const runs = page.runs.filter((run) => !run.isRotated && run.text.trim() !== "");
  return (x, top, bottom) => {
    const within = runs.filter((run) => run.y <= top && run.y >= bottom);
    const left = within.filter((run) => run.x + run.width <= x);
    const right = [...new Set(within.filter((run) => run.x >= x).map((run) => run.y))];
    if (left.length === 0 || right.length === 0) return false;
    // The left baselines sorted once, each right one searched by halves: linear in the runs (review of 06/12/2026).
    const baselines = left.map((run) => run.y).sort((a, b) => a - b);
    const met = right.filter((y) => hasNear(baselines, y, SAME_ROW_PT)).length;
    return met >= SHARED_ROWS * right.length && !isProse(left, x);
  };
}

/** Whether a sorted list holds a value within `within` of `y`. */
function hasNear(sorted: readonly number[], y: number, within: number): boolean {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! < y - within) low = middle + 1;
    else high = middle;
  }
  return low < sorted.length && sorted[low]! <= y + within;
}

/** Whether runs left of `x` are prose: grouped by baseline, the median line reaches `PROSE_FILL` of the width from the
 *  leftmost start to `x`. */
function isProse(runs: readonly PdfSourcePage["runs"][number][], x: number): boolean {
  const ends = new Map<number, number>();
  let start = Number.POSITIVE_INFINITY;
  for (const run of runs) {
    const key = Math.round(run.y / SAME_ROW_PT);
    ends.set(key, Math.max(ends.get(key) ?? Number.NEGATIVE_INFINITY, run.x + run.width));
    start = Math.min(start, run.x);
  }
  const width = x - start;
  if (!(width > 0)) return false;
  const fills = [...ends.values()].map((end) => (end - start) / width).sort((a, b) => a - b);
  return fills[fills.length >> 1]! >= PROSE_FILL;
}

/** The columns of every page of a PDF, from its bytes: for tests and drawing tools. */
export async function detectPdfPageColumns(bytes: Uint8Array): Promise<PageColumns[]> {
  const source = await readPdfSource(bytes, { shouldKeepOperators: (_pageIndex, runs) => runs.length > 0 });
  const signals = await detectPdfPageSignals(bytes, source, undefined, true);
  return source.pages.map((page, pageIndex) => pageColumnsOf(page, pageIndex, signals));
}
