/** Where a column break falls when no line is painted to mark it, so that a two-column page is not read in zigzag, and
 *  so that a label column is not read as one either.
 *  Not here: the reading order that uses it (`extractor/pdf-bands.ts`), the bordered-table case, which has real edges
 *  (`layout/geometry.ts`), nor the prose test the cut must pass (`./column-discriminant.ts`). */

import { computeMaximum, computeMinimum } from "../lib/extent";
import { hasProseInBands, type BandFragment } from "./column-discriminant";

/**
 * The column cut when no painted line gives it.
 *
 * Two columns share their baselines, so grouping by ordinate merges them into one line that runs edge to edge: at
 * line level every gutter is already closed. The gutter is therefore measured on the fragments.
 *
 * Transverse elements are hidden first. Nearly every two-column page carries a title or a banner astride the
 * columns; kept, they close the gutter and the page reads as one column.
 *
 * One gutter means columns. Several mean a grid, that is a borderless table, which this module leaves alone.
 *
 * A hanging indent is not a column: the blank between a bullet and its text looks like a gutter, and cutting there
 * detaches every bullet from its item. Hence a minimal column width (`MIN_COLUMN_PT`).
 */

export type GutterItem = BandFragment;

/**
 * Starting values to calibrate:
 *
 *   `MIN_GUTTER_PT`      8    a gutter narrower than a word is not one
 *   `MIN_SIDE_ITEMS`     4    per side; at 8 a small two-column page found none
 *   `TRANSVERSE_RATIO`   1.5  in median widths; at 3 a full-width line closed every gutter
 *   `GUTTER_APART_PT`   20    two boundaries closer than this describe the same blank
 */
const MIN_GUTTER_PT = 8;
const MIN_SIDE_ITEMS = 4;
const TRANSVERSE_RATIO = 1.5;
const GUTTER_APART_PT = 20;
/**
 * The minimal width of a column. Starting value to calibrate, with its two populations: a hanging indent taken for
 * a column, 5 pt (the width of a bullet); the columns of the one positive witness, 142 and 144 pt. Nothing measured
 * in between.
 *
 * The bias takes the low end of the interval: a narrow column missed leaves the page braided, a visible defect,
 * whereas a hanging indent cut in two detaches the bullets from their text, which nobody sees on the published page.
 */
export const MIN_COLUMN_PT = 40;

export interface Gutter {
  x: number;
  itemsLeft: number;
  itemsRight: number;
  widthPt: number;
  /** The extent of the narrower of the two sides, to be held against `MIN_COLUMN_PT`. */
  columnPt: number;
}

/** The horizontal extent of a group of fragments, from the left edge of the leftmost to the right edge of the
 *  rightmost. */
const measureSpan = (items: readonly GutterItem[]): number =>
  items.length === 0
    ? 0
    : computeMaximum(items, (item) => item.x + item.width) - computeMinimum(items, (item) => item.x);

/**
 * THE WHITE THAT EVERY LINE OF BOTH COLUMNS LEAVES, inside a white found among the kept fragments. The widest fragments
 * are hidden to FIND the white (`TRANSVERSE_RATIO`), but a hidden fragment that ends before the right column starts (or
 * starts after the left column ends) is a long line of its column, not a transverse: the cut must not cross it.
 * Measured on a catalogue page: a white of 219 to 314 among the kept fragments, its long left lines ending at 279; the
 * cut moves from 266 to 296. A fragment that crosses the whole white stays a transverse and is ignored. Undefined when
 * the lines close the white below `MIN_GUTTER_PT`: the middle of the first white stands.
 */
const findWhiteOfEveryLine = (
  textItems: readonly GutterItem[],
  start: number,
  end: number,
): { start: number; end: number } | undefined => {
  let whiteStart = start;
  let whiteEnd = end;
  for (const item of textItems) {
    const right = item.x + item.width;
    if (item.x < start && right > start && right <= end) whiteStart = Math.max(whiteStart, right);
    if (right > end && item.x >= start && item.x < end) whiteEnd = Math.min(whiteEnd, item.x);
  }
  if (whiteStart === start && whiteEnd === end) return undefined;
  return whiteEnd - whiteStart >= MIN_GUTTER_PT ? { start: whiteStart, end: whiteEnd } : undefined;
};

/**
 * Every clear gutter of a page: a vertical band that NO fragment crosses, with enough fragments on each side.
 *
 * Zero crossings is not a calibrated threshold: it is the definition of a column, and the most generous criterion
 * WITHOUT ANY wrong split.
 */
export function findGutters(items: readonly GutterItem[]): Gutter[] {
  const textItems = items.filter((item) => item.text.trim().length > 0);
  if (textItems.length < MIN_SIDE_ITEMS * 2) return [];

  const widths = [...textItems.map((item) => item.width)].sort((a, b) => a - b);
  const median = widths[Math.floor(widths.length / 2)] ?? 0;
  const narrowItems = median > 0 ? textItems.filter((item) => item.width <= median * TRANSVERSE_RATIO) : textItems;
  if (narrowItems.length < MIN_SIDE_ITEMS * 2) return [];

  const edges = [...new Set(narrowItems.flatMap((item) => [item.x, item.x + item.width]))].sort((a, b) => a - b);
  const gutters: Gutter[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const start = edges[i]!;
    const end = edges[i + 1]!;
    const widthPt = end - start;
    if (widthPt < MIN_GUTTER_PT) continue;
    const middle = (start + end) / 2;
    if (narrowItems.some((item) => item.x < middle && item.x + item.width > middle)) continue;
    const white = findWhiteOfEveryLine(textItems, start, end);
    const x = white === undefined ? middle : (white.start + white.end) / 2;
    const leftItems = narrowItems.filter((item) => item.x + item.width <= x);
    const rightItems = narrowItems.filter((item) => item.x >= x);
    if (leftItems.length < MIN_SIDE_ITEMS || rightItems.length < MIN_SIDE_ITEMS) continue;
    gutters.push({
      x,
      itemsLeft: leftItems.length,
      itemsRight: rightItems.length,
      widthPt: white === undefined ? widthPt : white.end - white.start,
      columnPt: Math.min(measureSpan(leftItems), measureSpan(rightItems)),
    });
  }
  return gutters.filter((gutter, i) => i === 0 || gutter.x - gutters[i - 1]!.x > GUTTER_APART_PT);
}

/** The fragments whose horizontal centre lies strictly between `from` and `to`. */
const findItemsCentredBetween = (items: readonly GutterItem[], from: number, to: number): GutterItem[] =>
  items.filter((item) => {
    const middle = item.x + item.width / 2;
    return middle > from && middle < to;
  });

/**
 * Two gutters that frame a sliver describe the same blank. Margin furniture set inside the gutter (a page number, a
 * vertical date, a bullet) splits it into two blanks further apart than `GUTTER_APART_PT`; each then has a
 * neighbouring band as narrow as the sliver, both fail `MIN_COLUMN_PT` and the page stays braided.
 *
 * No new threshold: the band in between is judged on `MIN_COLUMN_PT`. What is too narrow to be a column does not
 * separate two columns. The wider of the two blanks is kept, so the sliver falls into a real band.
 */
const withoutSlivers = (gutters: readonly Gutter[], textItems: readonly GutterItem[]): Gutter[] => {
  const kept: Gutter[] = [];
  for (const gutter of gutters) {
    const previous = kept[kept.length - 1];
    if (previous === undefined) {
      kept.push(gutter);
      continue;
    }
    const between = findItemsCentredBetween(textItems, previous.x, gutter.x);
    if (measureSpan(between) >= MIN_COLUMN_PT) kept.push(gutter);
    else if (gutter.widthPt > previous.widthPt) kept[kept.length - 1] = gutter;
  }
  return kept;
};

/** The gutters, without the first or last one when the band it leaves at the page's edge is narrower than
 *  `MIN_COLUMN_PT`: a margin of numbers or bullets, not a column (see `findColumnCut`). */
const withoutMarginBands = (gutters: readonly Gutter[], textItems: readonly GutterItem[]): Gutter[] => {
  const centreOf = (item: GutterItem): number => item.x + item.width / 2;
  const kept = [...gutters];
  const firstGutter = kept[0];
  if (
    firstGutter !== undefined &&
    measureSpan(textItems.filter((item) => centreOf(item) < firstGutter.x)) < MIN_COLUMN_PT
  )
    kept.shift();
  const lastGutter = kept[kept.length - 1];
  if (
    lastGutter !== undefined &&
    measureSpan(textItems.filter((item) => centreOf(item) > lastGutter.x)) < MIN_COLUMN_PT
  )
    kept.pop();
  return kept;
};

/** Every cut of a page, in increasing order, where `findColumnCut` abstains as soon as a page has more than one gutter.
 *
 *  Each gutter is judged on its two adjacent bands, never on the two halves of the page. Otherwise a three-column
 *  page with prose in two columns would validate the third by contagion, and the guard that a column of labels is
 *  not a column of text would fall where it protects most. The minimal width is checked on the band too:
 *  `columnPt` from `findGutters` measures everything on one side, which says nothing of a middle column.
 *
 *  Decides nothing of the reading order. */
export function findColumnCuts(items: readonly GutterItem[]): number[] {
  const textItems = items.filter((item) => item.text.trim().length > 0);
  const gutters = withoutSlivers(findGutters(items), textItems);
  if (gutters.length === 0) return [];
  const cutPositions = gutters.map((gutter) => gutter.x);

  return cutPositions.filter((x, index) => {
    const from = index === 0 ? Number.NEGATIVE_INFINITY : cutPositions[index - 1]!;
    const to = index === cutPositions.length - 1 ? Number.POSITIVE_INFINITY : cutPositions[index + 1]!;
    const between = findItemsCentredBetween(textItems, from, to);
    const leftItems = between.filter((item) => item.x + item.width / 2 < x);
    const rightItems = between.filter((item) => item.x + item.width / 2 >= x);
    if (measureSpan(leftItems) < MIN_COLUMN_PT || measureSpan(rightItems) < MIN_COLUMN_PT) return false;
    return hasProseInBands(between, x);
  });
}

/**
 * The column cut of a page, or nothing: an abscissa only when the page carries a single gutter and both bands it
 * separates carry prose. Several gutters describe a grid, a borderless table, and cutting it in two columns would
 * lie about what it is. Abstaining is the default.
 *
 * Written limit: an imposed booklet stays braided. Its fold is a clear gutter, but the sparse right-hand pages leave
 * further blanks, so the page counts as a grid and each published line glues the left page to the right one. No
 * setting of this module answers it (gutter width is an inverted discriminant, and the prose guard refuses the
 * bands); it takes a recursive cut by projection profile (XY-cut), horizontal bands before any gutter.
 */
export function findColumnCut(items: readonly GutterItem[]): number | undefined {
  const textItems = items.filter((item) => item.text.trim().length > 0);
  // A COLUMN OF NUMBERS IS NOT A COLUMN. The blank between a paragraph number and its text makes a gutter of its own,
  // three on a catalogue page, and the count below would abstain. A band narrower than `MIN_COLUMN_PT` at the page's
  // edge, or between two gutters (`withoutSlivers`), is a margin of numbers: its gutter is not counted. The prose guard
  // below still judges the cut.
  const gutters = withoutMarginBands(withoutSlivers(findGutters(items), textItems), textItems);
  const singleGutter = gutters.length === 1 ? gutters[0]! : undefined;
  // The width is checked here, not in `findGutters`: dropping a narrow gutter before the count turns a two-gutter
  // grid into a one-gutter page, that is declares a label/value table "two columns". `findGutters` measures,
  // `findColumnCut` decides.
  if (singleGutter === undefined || singleGutter.columnPt < MIN_COLUMN_PT) return undefined;

  // A column of labels is not a column of text: a "label | value" form read in two bands gives every label, then
  // every value. So both bands must carry prose. The measure takes every fragment of the page, not the ones
  // `findGutters` keeps: hiding the transverse ones serves to find the blank, not to describe what the bands hold.
  return hasProseInBands(items, singleGutter.x) ? singleGutter.x : undefined;
}

/** The abscissas that describe the same cut, within 10 pt, grouped, in increasing order. */
const groupNearbyCuts = (cuts: readonly number[]): number[][] => {
  const groups: number[][] = [];
  for (const x of [...cuts].sort((a, b) => a - b)) {
    const lastGroup = groups[groups.length - 1];
    if (lastGroup !== undefined && x - lastGroup[lastGroup.length - 1]! <= 10) lastGroup.push(x);
    else groups.push([x]);
  }
  return groups;
};

/** The middle member of a group of nearby cuts, the abscissa that stands for the group. */
const pickRepresentative = (group: readonly number[]): number => group[Math.floor(group.length / 2)]!;

/** The group of cuts most pages found, the first one on a tie. Its callers pass a non-empty list; an empty one gives an
 *  empty group instead of throwing. */
const findLargestGroup = (groups: readonly number[][]): number[] => {
  let largest: number[] = [];
  for (const group of groups) if (group.length > largest.length) largest = group;
  return largest;
};

/**
 * The column cut of a document, decided once for all its pages. This is an invariant, not an optimisation: decided
 * page by page, two pages of identical geometry read differently as soon as a threshold falls on one side for one
 * and on the other for the second.
 *
 * The abscissa that comes back on the most pages wins, within 10 pt. One page is enough to found it, and it then
 * holds for all. Applied to a page without columns it breaks nothing: the banded reading falls back to no partition
 * when a full-width line crosses the cut inside the zone.
 */
export function findDocumentColumnCut(pages: readonly (readonly GutterItem[])[]): number | undefined {
  const groups = groupNearbyCuts(pages.map(findColumnCut).filter((x): x is number => x !== undefined));
  if (groups.length === 0) return undefined;
  return pickRepresentative(findLargestGroup(groups));
}

/**
 * The cuts of a document: the invariant of `findDocumentColumnCut` held on several cuts. The rule (one page founds an
 * abscissa, which then holds for all) applies to each group instead of the largest one only. A page whose own
 * bands the prose guard refuses thus still gets the cuts another page founded.
 */
export function findDocumentColumnCuts(pages: readonly (readonly GutterItem[])[]): number[] {
  return findDocumentCuts(pages, findColumnCuts);
}

/** The same rule for another producer of cuts than the gutter: what is shared is the decision at document scale,
 *  not the evidence that founds it. */
export function findDocumentCuts(
  pages: readonly (readonly GutterItem[])[],
  cutsOfPage: (page: readonly GutterItem[]) => readonly number[],
): number[] {
  return rankDocumentCuts(pages, cutsOfPage).all;
}

/** The same cuts, and the one that rules when a single cut is allowed.
 *
 *  The dominant cut is the one most pages found, never `all[0]`: it also serves the `columns` block of a table and
 *  the centred container, so taking the leftmost cut degraded pages whose cuts had not changed. */
export function rankDocumentCuts(
  pages: readonly (readonly GutterItem[])[],
  cutsOfPage: (page: readonly GutterItem[]) => readonly number[],
): { all: number[]; dominant: number | undefined } {
  const groups = groupNearbyCuts(pages.flatMap((page) => [...cutsOfPage(page)]));
  if (groups.length === 0) return { all: [], dominant: undefined };
  const dominant = pickRepresentative(findLargestGroup(groups));
  return { all: keepCutsApart(groups), dominant };
}

/**
 * Two cuts closer than `MIN_COLUMN_PT` describe the same boundary, and one survives. The 10 pt grouping says
 * nothing of two abscissas founded by different pages 11 or 30 pt apart: applied together to every page, they cut
 * a band narrower than a word.
 *
 * No new threshold. The cut most pages carry is kept; on a tie the leftmost, so that the choice does not depend on
 * the order the pages are visited.
 */
function keepCutsApart(groups: readonly (readonly number[])[]): number[] {
  const byStrength = [...groups].sort((a, b) => b.length - a.length || pickRepresentative(a) - pickRepresentative(b));
  const kept: number[] = [];
  for (const group of byStrength) {
    const x = pickRepresentative(group);
    if (!kept.some((other) => Math.abs(other - x) < MIN_COLUMN_PT)) kept.push(x);
  }
  return kept.sort((a, b) => a - b);
}
