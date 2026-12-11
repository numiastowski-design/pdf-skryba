/** THE TRIMMED PAGE, READ FROM ITS CROP MARKS (the owner, 07/12/2026, `sd-3776780` p5 and p7): a page exported with its
 *  printer's marks shows, in each corner, two short strokes whose lines meet at the corner of the finished page. Text
 *  wholly outside that box sits in the bleed or the slug, cut off with the paper's edge: the ends of a neighbour page's
 *  column peeking past the bleed clip (« Marie-e Antoinette »), never the page's own text.
 *  Decides: where the finished page is, or that it cannot tell (`undefined`); which runs lie wholly outside it; that
 *  their text joins the deliberate removals (`withTrimRemovals`).
 *  NOT here: the marks themselves (`extractor/pdf-visible-marks.ts`, through `tables/detect/pdf-table-detector.ts#walkPage`);
 *  when the runs are dropped (`extractor/pdf.ts`, before the layout reads them).
 *  In the furniture module since 11/12/2026 (moved from `extractor/`): text in the bleed or the slug is page furniture of
 *  the printer, left out of the page as running headers are, so its five rules are this module's own. A dropped run is a deliberate removal: the conservation check does
 *  not count it lost.
 *  Two readings must agree, else it abstains: each edge of the finished page is given by the marks of two corners (left by
 *  top-left and bottom-left, top by top-left and top-right...), and all four corners must carry their two marks. A page
 *  whose TrimBox is declared smaller than its MediaBox is already cut to it by the reader; this reads the pages exported
 *  with the marks but no TrimBox (`sd-3776780`: TrimBox = MediaBox, marks 26.5 pt in, bleed 5 mm). */

import type { MarkBox, VisibleMark } from "../extractor/pdf-visible-marks";
import type { PdfTextRun } from "../extractor/pdf-source";

/** A crop mark is a hairline: its box is no thicker than this, in points. Starting value to calibrate (`sd-3776780`:
 *  0 pt, a stroke's width is not in its box). */
const HAIRLINE_PT = 0.5;
/** A crop mark's length, in points. Starting values to calibrate (`sd-3776780`: 15 pt; the common export presets draw
 *  them from 3 to 30 mm, 8.5 to 85 pt). */
const MIN_MARK_PT = 5;
const MAX_MARK_PT = 90;
/** How far into the page a corner reaches: the marks lie in this share of the width or height from an edge. Starting
 *  value to calibrate (`sd-3776780`: marks within 6 % of the width). */
const CORNER_SHARE = 0.2;
/** Two readings of one edge agree within this, in points. */
const SAME_EDGE_PT = 0.5;

interface Page {
  readonly width: number;
  readonly height: number;
  /** The y of the view's bottom edge (`PdfSourcePage.bottom`). */
  readonly bottom: number;
}

type Segment = { readonly along: number; readonly from: number; readonly to: number };

/** The two readings of an edge, or `undefined` when they disagree or one is missing. */
const agree = (first: number | undefined, second: number | undefined): number | undefined =>
  first !== undefined && second !== undefined && Math.abs(first - second) <= SAME_EDGE_PT
    ? (first + second) / 2
    : undefined;

/** The finished page drawn by the crop marks, or `undefined` when the marks do not say it in all four corners alike. */
export const findTrimBox = (marks: readonly VisibleMark[], page: Page): MarkBox | undefined => {
  const top = page.bottom + page.height;
  const right = page.width;
  const [nearX, nearY] = [page.width * CORNER_SHARE, page.height * CORNER_SHARE];
  const horizontal: Segment[] = [];
  const vertical: Segment[] = [];
  for (const mark of marks) {
    if (mark.kind !== "stroke") continue;
    const [wide, tall] = [mark.xMax - mark.xMin, mark.yMax - mark.yMin];
    if (tall <= HAIRLINE_PT && wide >= MIN_MARK_PT && wide <= MAX_MARK_PT)
      horizontal.push({ along: (mark.yMin + mark.yMax) / 2, from: mark.xMin, to: mark.xMax });
    else if (wide <= HAIRLINE_PT && tall >= MIN_MARK_PT && tall <= MAX_MARK_PT)
      vertical.push({ along: (mark.xMin + mark.xMax) / 2, from: mark.yMin, to: mark.yMax });
  }
  // A horizontal mark stands beside the page, in the margin left or right of it, near the top or the bottom: it gives
  // a top or bottom edge. A vertical one stands above or below the page, near the left or the right: a left or right edge.
  const pick = (segments: Segment[], isBeside: (s: Segment) => boolean, isNear: (s: Segment) => boolean) =>
    segments.find((s) => isBeside(s) && isNear(s));
  const nearTop = (s: Segment) => top - s.along <= nearY;
  const nearBottom = (s: Segment) => s.along - page.bottom <= nearY;
  const nearLeft = (s: Segment) => s.along <= nearX;
  const nearRight = (s: Segment) => right - s.along <= nearX;
  const leftOfPage = (s: Segment) => s.to <= nearX;
  const rightOfPage = (s: Segment) => s.from >= right - nearX;
  const abovePage = (s: Segment) => s.from >= top - nearY;
  const belowPage = (s: Segment) => s.to <= page.bottom + nearY;
  const rows = [
    pick(horizontal, leftOfPage, nearTop),
    pick(horizontal, rightOfPage, nearTop),
    pick(horizontal, leftOfPage, nearBottom),
    pick(horizontal, rightOfPage, nearBottom),
  ];
  const columns = [
    pick(vertical, abovePage, nearLeft),
    pick(vertical, belowPage, nearLeft),
    pick(vertical, abovePage, nearRight),
    pick(vertical, belowPage, nearRight),
  ];
  const yMax = agree(rows[0]?.along, rows[1]?.along);
  const yMin = agree(rows[2]?.along, rows[3]?.along);
  const xMin = agree(columns[0]?.along, columns[1]?.along);
  const xMax = agree(columns[2]?.along, columns[3]?.along);
  if (xMin === undefined || xMax === undefined || yMin === undefined || yMax === undefined) return undefined;
  if (xMin >= xMax || yMin >= yMax) return undefined;
  // Each of the eight marks stays outside the finished page, as a crop mark does: a horizontal one ends before the left
  // edge or starts past the right one, a vertical one ends below the bottom or starts above the top.
  const isClear =
    rows.every((s) => s !== undefined && (s.to <= xMin + SAME_EDGE_PT || s.from >= xMax - SAME_EDGE_PT)) &&
    columns.every((s) => s !== undefined && (s.to <= yMin + SAME_EDGE_PT || s.from >= yMax - SAME_EDGE_PT));
  return isClear ? { xMin, xMax, yMin, yMax } : undefined;
};

/** Whether a run lies wholly outside the finished page. */
export const isOutsideTrim = (run: PdfTextRun, trim: MarkBox): boolean =>
  run.x + run.width <= trim.xMin || run.x >= trim.xMax || run.y + run.height <= trim.yMin || run.y >= trim.yMax;

/** Each page's runs without those wholly outside its finished page, and the texts dropped, by page (deliberate removals). */
export const dropOutsideTrim = (
  items: readonly PdfTextRun[][],
  trimByPage: ReadonlyMap<number, MarkBox>,
): { items: PdfTextRun[][]; removedByPage: string[][] } => {
  const removedByPage: string[][] = items.map(() => []);
  const kept = items.map((runs, pageIndex) => {
    const trim = trimByPage.get(pageIndex);
    if (trim === undefined) return runs;
    return runs.filter((run) => {
      if (!isOutsideTrim(run, trim)) return true;
      if (run.text.trim() !== "") removedByPage[pageIndex]!.push(run.text);
      return false;
    });
  });
  return { items: kept, removedByPage };
};

/** The layout's result with the text dropped outside the trim (`dropOutsideTrim`) added to its deliberate removals, per
 *  page and in all: dropped on purpose, it is never counted lost by the controls. */
export const withTrimRemovals = <Laid extends { deliberateRemovals: string[]; deliberateRemovalsByPage: string[][] }>(
  laid: Laid,
  removedByPage: readonly (readonly string[])[],
): Laid => ({
  ...laid,
  deliberateRemovals: [...laid.deliberateRemovals, ...removedByPage.flat()],
  deliberateRemovalsByPage: laid.deliberateRemovalsByPage.map((removed, index) => [
    ...removed,
    ...(removedByPage[index] ?? []),
  ]),
});
