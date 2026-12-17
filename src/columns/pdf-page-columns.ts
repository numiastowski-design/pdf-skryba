/** The columns of each page of a PDF, from our reader's output: the text runs, the visible marks of the page's one walk
 *  (`tables/detect/page-walk.ts#walkPage`) and the table regions it found, handed to the geometry (`columns/page-columns.ts`).
 *  Decides: what a text run's box is for the columns, and which box a table region is (its outer boundaries, as the
 *  detector gives them: no growth, no correction).
 *  Written limit: the page starts at x = 0 (`PdfSourcePage` carries no left edge), so a CropBox shifted in x cuts the
 *  content on the right and the rule abstains there.
 *  Written limit (17/12/2026, 282-dsfa p1): a one-row box of two bordered cells (« DSFA [Thema/System] | Version 1.0 »)
 *  under a logo and a right-aligned address is found by no table detector, so no table region stops the cut at 347 pt:
 *  its two cells are published as the ends of the two columns above, not as a table.
 *  NOT here: the column rules (`columns/page-columns.ts`), the reading of a page on its zones (`reading/pdf-bands.ts`), which
 *  `pdf.ts` asks for with the zones made here. */

import { zoneTree, type RowsMeet } from "./pdf-zone-tree";
import {
  findPageColumns,
  type ColumnBox,
  type ColumnLine,
  type ColumnMark,
  type ColumnText,
  type PageColumns,
} from "./page-columns";
import type { DeclaredZone } from "../model";
import type { VisibleMark } from "../extractor/pdf-visible-marks";
import type { PdfSourcePage } from "../extractor/pdf-source";
import { ASCENT_EM, DESCENT_EM, SAME_ROW_PT } from "./rules";
import { withFamilyColumns } from "./families";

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

/** The written spaces of a page: each single space run, as its own box, blocks a column where it stands (07/12/2026,
 *  with the owner: a column never passes between two words of a line). A run of several blanks (a tab drawn as spaces)
 *  does not block: it may stand in a gutter. Runs drawn end to end with no space between them (`11-pmogo` p6: « d » ends
 *  at 462.29, « ’ » starts at 462.34) are kept together by the gutter's minimum width (`columns/page-columns.ts`).
 *  Tried then dropped (4.3.0 to 4.6.0): joints between the neighbouring runs of one line, found by a walk over the runs
 *  sorted by baseline then x. Two columns' lines sit a hair apart (`sd-2479793` p2: 351.71 and 351.70; `47` p3: 628.1
 *  and 628.0999999999999), so the walk took a right column's last run for the left column's first one's neighbour and
 *  built a joint across every gutter (207.2 to 660 pt): the page was read in rows across its columns.
 *  A single space run `TAB_SPACE_EM` wide or more is a TAB (16/12/2026), handed apart: it blocks only on a line alone
 *  between two corridors (`./page-columns.ts`, rule 3). Word draws a tab as one space run out to the tab stop, and a
 *  financial statement's tabs (`05-canada` p10: 22 runs, 2.5 to 33.6 em) blocked every white between its labels and
 *  its figures: no column, no table. */
function writtenSpaces(page: PdfSourcePage): { spaces: ColumnBox[]; tabs: ColumnBox[] } {
  const runs = page.runs.filter((run) => !run.isRotated && run.text === " ");
  const isTab = (run: PdfSourcePage["runs"][number]): boolean => run.width >= TAB_SPACE_EM * run.fontSize;
  return { spaces: runs.filter((run) => !isTab(run)).map(boxOf), tabs: runs.filter(isTab).map(boxOf) };
}

/** Starting value to calibrate: a single space run this many em wide is a tab, not a space between words. Measured on
 *  the 29 910 single space runs of the 193 fixture PDFs (16/12/2026): justified word spaces up to 1.51 em (`47` p4, a
 *  PDFium line whose every space is 1.51 em), the tabs from 0.94 em (`17-fr` p10, « 31 mars ⇥ 31 mars »); between
 *  1.51 and 1.67 em, none. The bias, chosen: the tabs under it (list markers at 0.97 to 1.54 em, that header) keep
 *  blocking, as before, rather than a justified line letting a column through.
 *  Tried then dropped: 0.9 em, the coordinate tables' `WORD_SPACE_EM` (`tables/coordinates/coordinate-table.ts`): 66
 *  justified word spaces of `47` stand between 0.91 and 1.51 em. */
const TAB_SPACE_EM = 1.6;

/** A table region's bounds, as the columns read them. */
interface GridBounds {
  colBoundaries: readonly number[];
  rowBoundaries: readonly number[];
}

/** What the columns read of the table detector's page signals, in the shape they need: declared here so that the columns
 *  name no type of the tables (the tables reach the columns through the images). The detector's `PdfPageSignals` fits
 *  it as it stands. */
export interface ColumnPageSignals {
  grids: readonly { pageIndex: number; grid?: GridBounds; regions?: readonly { grid: GridBounds }[] }[];
  visibleByPage: ReadonlyMap<number, VisibleMark[]>;
  visibleOverflowPages: ReadonlySet<number>;
}

/** The table regions the detector found on a page, as boxes, exactly as given: a grid's boundaries are already in
 *  default user space (y upwards), the space of the text runs and of the marks. Tried then dropped: reading the row
 *  boundaries from the page's top, which put each region at the mirrored height, over another table or over prose
 *  (`pdf-page-columns.fixtures.test.ts`). */
export function tableBoxes(signals: ColumnPageSignals, pageIndex: number): ColumnBox[] {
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

/** Starting values to calibrate: a drawn mark is a rule when it is this thin (the tolerance a drawn element loses on
 *  each edge, `columns/page-columns.ts`), or flat and long: thinner than a line of small text and this many times
 *  longer than thick. An annual report draws the rules of its figures as filled bars 3 to 4 pt thick (08/12/2026). */
const RULE_MAX_PT = 2;
const BAR_MAX_PT = 6;
const BAR_MIN_RATIO = 20;

/** Whether a drawn mark is a rule: it separates, and says nothing of the columns of an article or of a table. */
function isRule(mark: ColumnMark): boolean {
  if (mark.kind === "image") return false;
  const thick = Math.min(mark.xMax - mark.xMin, mark.yMax - mark.yMin);
  const long = Math.max(mark.xMax - mark.xMin, mark.yMax - mark.yMin);
  return thick <= RULE_MAX_PT || (thick <= BAR_MAX_PT && long >= BAR_MIN_RATIO * thick);
}

/** The columns of one page of an already-read document. A table region as thin as a rule (`isRule`) is a rule, not a
 *  wall (16/12/2026): left out of the regions, the marks it holds count on their own, as the rules they are.
 *  `05-canada` p10: the detector's « vector-borders » regions stand 2.4 pt high, one around a rule of each statement,
 *  and each one cut every gutter of its statement: no column, no table. Measured on the 835 regions of the fixture
 *  PDFs (16/12/2026): rules by that test, 0 pt (`49` p21), 2.2 by 52 pt (`04` p7), 2.4 by 370 to 424 pt (`05` and
 *  `17` p10, p11), 4.2 by 373 pt (`06` p89); the thinnest region kept, 2.2 by 39 pt (`04` p8), then 3.4 by 14 pt.
 *  `withoutRules`: the thin rules are left out, for a document that is an article (`./pdf-article-verdict.ts`): there a rule separates, under a running title or over the
 *  footnotes of a column, and says nothing of the columns. A journal's page (`sd-4133285` p3): two rules under the
 *  running title cut a 15.5 pt white into 7.9, 4 and 3.6 pt, none a corridor, and each gutter came out in pieces.
 *  Tried then dropped (08/12/2026), on every document: no rule at all (15 documents of 117 change, the figures of
 *  three annual reports stacked by column); only the rules that cross a column found without them (11 change). */
export function pageColumnsOf(
  page: PdfSourcePage,
  pageIndex: number,
  signals: ColumnPageSignals,
  withoutRules = false,
): PageColumns {
  if (signals.visibleOverflowPages.has(pageIndex)) return { corridors: [], columns: [] };
  const bottom = page.bottom ?? 0;
  const marks = signals.visibleByPage.get(pageIndex) ?? [];
  const box = { xMin: 0, xMax: page.width, yMin: bottom, yMax: bottom + page.height };
  const texts = textBoxes(page);
  const tables = tableBoxes(signals, pageIndex).filter((region) => !isRule({ ...region, kind: "fill" }));
  const found = findPageColumns({
    page: box,
    texts,
    marks: withoutRules ? marks.filter((mark) => !isRule(mark)) : marks,
    tables,
    ...writtenSpaces(page),
  });
  // The case families, over the general search (`./families/index.ts`): a framed box beside the text is its own column.
  return { ...found, columns: withFamilyColumns(found.columns, tables, texts, box) };
}

/** The column zones of a page, for the band reading (`reading/pdf-bands.ts#readingZones`): a tree (`columns/pdf-zone-tree.ts`). */
export function declaredZones(columns: readonly ColumnLine[], rowsMeet?: RowsMeet): DeclaredZone[] {
  return zoneTree(columns, rowsMeet);
}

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

/** Whether runs are prose: grouped by baseline, the median line reaches `PROSE_FILL` of the width from the leftmost
 *  start to `x`: the line the runs stand left of, or, without one, their own furthest end. */
export function isProse(runs: readonly PdfSourcePage["runs"][number][], x?: number): boolean {
  const ends = new Map<number, number>();
  let start = Number.POSITIVE_INFINITY;
  let furthest = Number.NEGATIVE_INFINITY;
  for (const run of runs) {
    const key = Math.round(run.y / SAME_ROW_PT);
    ends.set(key, Math.max(ends.get(key) ?? Number.NEGATIVE_INFINITY, run.x + run.width));
    start = Math.min(start, run.x);
    furthest = Math.max(furthest, run.x + run.width);
  }
  const width = (x ?? furthest) - start;
  if (!(width > 0)) return false;
  const fills = [...ends.values()].map((end) => (end - start) / width).sort((a, b) => a - b);
  return fills[fills.length >> 1]! >= PROSE_FILL;
}
