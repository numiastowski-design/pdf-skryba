/** Whether a page is read as two or more bands rather than one column, and where that zone begins and ends.
 *  NOT here: where the cut itself falls (`columns/gutter.ts` for a gutter, `layout/geometry.ts` for a painted edge), nor
 *  what each band becomes (`extractor/pdf-image-anchors.ts` for the container, `paragraphs/pdf-paragraphs.ts` for the
 *  paragraphs). */

import { cutAt } from "../columns";
import { computeMaximum, computeMinimum } from "../lib/extent";
import { findMode } from "../layout/mode";
import type { PositionedItem } from "../extractor/pdf-model";
import { groupItemsIntoLines } from "../extractor/pdf-lines";
import { wordHeads } from "../extractor/pdf-word-pieces";
import { SAME_LINE_PT } from "./rules";

/**
 * The four parts of a page read in two bands.
 *
 * The column zone is bounded by the lines that hold text on both sides of the cut with no fragment across it.
 * What is above and below the zone stays in document order; the zone reads as the whole left band, then the right.
 * Tried then dropped: splitting the page into runs of full-width lines against the others. The last line of a
 * paragraph is always shorter, so it left its paragraph and became one of its own.
 * Each segment is rebuilt into paragraphs separately: from the bottom of the left column to the top of the right
 * one the gap is negative, hence no break, and the two columns would merge into one paragraph.
 */
export interface BandedSplit<T> {
  above: T[][];
  left: T[][];
  right: T[][];
  below: T[][];
}

/**
 * THE RUN OF LINES BETWEEN TWO FULL-WIDTH LINES THAT HOLDS THE MOST STRADDLING LINES.
 *
 * Lines are walked top to bottom. A line that CROSSES a cut closes the run in progress; every other line extends
 * it. The run returned is the one with the most straddling lines (text on both sides of a cut) — on a tie the
 * highest, because a document reads top to bottom and a tie-break must be deterministic.
 *
 * A RUN KEEPS THE LINES THAT SIT IN ONE BAND ONLY. A column may open a point above the first row the other columns also
 * fill; were the zone to begin at the highest STRADDLING line, that line, alone in its column at the zone's edge, would
 * go « above » and be published before the whole page. A line between two full-width lines that crosses no cut is
 * column content wherever it stands; the straddling lines decide WHICH run is the zone, not its extent. A full-width
 * paragraph still closes the run.
 *
 * ONE EXCEPTION, AT THE TOP EDGE: lines in the FIRST band only, before the first line that proves anything, stay
 * above. A lead paragraph may cross the cut on its first lines and end on a short line that sits in band 1 — the
 * paragraph's wrap, which in the zone would become a paragraph of its own at the head of column 1. A wrap of a
 * full-width paragraph always returns to the left margin; a line alone in band 2 or beyond cannot be one. For band 1
 * the reading order is the same either way, only the paragraph changes.
 */
const longestRun = <T extends PositionedItem>(
  groups: readonly T[][],
  banded: readonly T[][],
  spansCut: (group: readonly T[]) => boolean,
  firstBandOnly: (group: readonly T[]) => boolean,
): { lines: T[][]; straddling: number } => {
  const isBanded = new Set(banded);
  const runs: { lines: T[][]; straddling: number }[] = [];
  let current: T[][] = [];
  const close = (): void => {
    if (current.length > 0)
      runs.push({ lines: current, straddling: current.filter((line) => isBanded.has(line)).length });
    current = [];
  };
  for (const group of [...groups].sort((a, b) => b[0]!.y - a[0]!.y)) {
    if (spansCut(group)) close();
    else current.push(group);
  }
  close();
  const best = runs.reduce<{ lines: T[][]; straddling: number }>(
    (kept, run) => (run.straddling > kept.straddling ? run : kept),
    { lines: [], straddling: 0 },
  );
  const start = best.lines.findIndex((line) => isBanded.has(line) || !firstBandOnly(line));
  return { lines: start < 0 ? [] : best.lines.slice(start), straddling: best.straddling };
};

/**
 * HOW MANY STRADDLING LINES A ZONE FOUND BELOW OR ABOVE ANOTHER NEEDS. The first zone of a page is the best run, whatever
 * its size. A zone looked for in what is left is judged alone, and ONE straddling line is one reading: the axis labels of
 * a chart, or a borderless table's rows, sit on both sides of the cut for one to three lines. Starting value to
 * calibrate: real column blocks found below a headline hold 4 to 38 lines, labels and table rows 1 to 3.
 */
export const MIN_SUBZONE_LINES = 4;

/**
 * 🔴 SECURITY BOUND: HOW MANY ZONES ONE PAGE IS CUT INTO AT MOST. Each zone found above or below another re-reads what is
 * left (`readBands` on the `remainder`), so a page of N zones costs N passes over its items. Beyond the cap the rest of
 * the page is published full-width, with no new zone: the bias is « we publish ». Starting value to calibrate: a real
 * page holds a few zones, a hostile page could ask for one per headline, thousands of them.
 */
export const MAX_BAND_ZONES_PER_PAGE = 64;

/**
 * A ZONE THAT STANDS ALONE IS FOUNDED TWICE: at least `MIN_SUBZONE_LINES` straddling lines, AND fragments of several
 * words on both sides of each cut. A borderless financial table may hold many rows astride the document's cut — labels
 * on the left, figures on the right — and read as columns it loses its rows. A table paints ONE fragment per cell, of one
 * or two tokens; a line of prose is a fragment of several words.
 *
 * Starting value to calibrate, between two populations (words per fragment of the POORER side of the cut, zones of 4
 * lines and more): table rows read as a zone 1.0 to 1.1, real column zones under a headline 1.9 to 5.7. The 4 words per
 * fragment of `columns/column-discriminant.ts#hasProseInBands` answers another question (a label column against prose)
 * and would refuse real zones. Words per LINE was tried and discarded: a real narrow column can carry fewer words a line
 * than a table row.
 */
export const MIN_WORDS_PER_ZONE_FRAGMENT = 1.5;

/** The mean number of words per fragment. */
const wordsPerFragment = (fragments: readonly { text: string }[]): number =>
  fragments.reduce(
    (sum, fragment) =>
      sum +
      fragment.text
        .trim()
        .split(/\s+/)
        .filter((word) => word.length > 0).length,
    0,
  ) / Math.max(1, fragments.length);

/** Whether a zone looked for above or below another is founded on its own (see `MIN_WORDS_PER_ZONE_FRAGMENT`). */
const standsAloneAsZone = <T extends PositionedItem>(
  zoneLines: readonly T[][],
  straddling: number,
  cuts: readonly number[],
): boolean => {
  if (straddling < MIN_SUBZONE_LINES) return false;
  const ink = zoneLines.flat().filter((item) => item.text.trim() !== "");
  return cuts.every((cut) => {
    const sides = [
      ink.filter((item) => item.x + item.width / 2 < cut),
      ink.filter((item) => item.x + item.width / 2 >= cut),
    ];
    return sides.every((side) => side.length > 0 && wordsPerFragment(side) >= MIN_WORDS_PER_ZONE_FRAGMENT);
  });
};

/** Whether an item carries ink: blank filler items take no part in any geometric decision. */
const isInked = (item: PositionedItem): boolean => item.text.trim().length > 0;

/** The inked items of a line. */
const inked = <T extends PositionedItem>(group: readonly T[]): T[] => group.filter(isInked);

/** The items of a line on one side, without the blanks at its two ends (the gutter filler); the document's spaces
 *  between its words stay. Empty when the side holds no ink. */
const sideWithoutBlankEnds = <T extends PositionedItem>(group: readonly T[], isOnSide: (item: T) => boolean): T[] => {
  const items = group.filter(isOnSide);
  const first = items.findIndex(isInked);
  if (first < 0) return [];
  const last = items.length - 1 - [...items].reverse().findIndex(isInked);
  return items.slice(first, last + 1);
};

/**
 * The most frequent of `starts`, seen at least twice; `undefined` when no start repeats. Each start joins the FIRST
 * known start (in the order met) within `SAME_LINE_PT`, else becomes a known start of its own.
 *
 * Known starts are kept in buckets one tolerance wide, so a start looks at a few buckets instead of every known start
 * (that scan was squared in the distinct starts, and a hostile page can start every line elsewhere). Two known starts
 * are more than a tolerance apart, so a bucket holds one in practice; it is a list only so that a rounding at huge
 * coordinates cannot lose one. A non-finite start matches no known start (`Math.abs` of it is NaN or infinite) and
 * joins only an identical one, through the counts map.
 */
export const mostFrequentStart = (starts: readonly number[]): number | undefined => {
  const counts = new Map<number, number>();
  const buckets = new Map<number, number[]>();
  const metAt = new Map<number, number>();
  const bucketOf = (x: number): number => Math.floor(x / SAME_LINE_PT);
  const firstKnownNear = (x: number): number | undefined => {
    if (!Number.isFinite(x)) return undefined;
    let found: number | undefined;
    // One bucket of margin each side: `x ± SAME_LINE_PT` may round. At most five buckets, counted by an offset: at a
    // huge coordinate `bucket + 1 === bucket`, and a loop stepping the bucket itself would never end.
    const low = bucketOf(x - SAME_LINE_PT) - 1;
    const high = bucketOf(x + SAME_LINE_PT) + 1;
    const seen = new Set<number>();
    for (let offset = 0; offset <= 4 && low + offset <= high; offset++) seen.add(low + offset);
    for (const bucket of seen)
      for (const known of buckets.get(bucket) ?? [])
        if (Math.abs(known - x) <= SAME_LINE_PT && (found === undefined || metAt.get(known)! < metAt.get(found)!))
          found = known;
    return found;
  };
  for (const x of starts) {
    const key = firstKnownNear(x) ?? x;
    if (!counts.has(key) && Number.isFinite(key)) {
      metAt.set(key, metAt.size);
      const bucket = buckets.get(bucketOf(key));
      if (bucket === undefined) buckets.set(bucketOf(key), [key]);
      else bucket.push(key);
    }
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const edge = findMode(counts, "smallest");
  return edge !== undefined && counts.get(edge)! >= 2 ? edge : undefined;
};

/** A column's text edge: the most frequent line start, seen at least twice; `undefined` when no start repeats. */
const columnEdge = <T extends PositionedItem>(segments: readonly T[][]): number | undefined =>
  mostFrequentStart(segments.map((segment) => computeMinimum(segment, (item) => item.x)));

/** Whether one inked fragment of the line spans the column edge (see the edge rule in `bandedSplit`). */
const crossesEdge = <T extends PositionedItem>(group: readonly T[], edge: number | undefined): boolean =>
  edge !== undefined &&
  inked(group).some((item) => item.x < edge - SAME_LINE_PT && item.x + item.width > edge + SAME_LINE_PT);

/** The page split at one cut into the four parts of `BandedSplit`, or `undefined` when no zone holds (see `longestRun`). */
export const bandedSplit = <T extends PositionedItem>(
  pageItems: readonly T[],
  cut: number | undefined,
  bound?: number,
  {
    standsAlone = false,
    innerCuts = [],
  }: {
    /** True for a zone looked for above or below another one: it must then be founded on its own (`standsAloneAsZone`). */
    standsAlone?: boolean;
    /** The document's other cuts: a side that one of them will split again holds several columns, and has no ONE edge. */
    innerCuts?: readonly number[];
  } = {},
): BandedSplit<T> | undefined => {
  const groups = groupItemsIntoLines(pageItems);
  if (cut === undefined || groups.length === 0) return undefined;

  // Blank filler items take no part in any geometric decision: the filler of a two-column line runs from the end of
  // the left column to the start of the right one, so it crosses the cut and every line would read as full-width.
  const isLeftOf = (item: T): boolean => item.x + item.width / 2 < cut;
  const spansCut = (group: readonly T[]): boolean =>
    inked(group).some((item) => item.x < cut && item.x + item.width > cut);
  const straddles = (group: readonly T[]): boolean =>
    !spansCut(group) && inked(group).some(isLeftOf) && inked(group).some((item) => !isLeftOf(item));

  // A cut can be bound to the top band: a header in two blocks side by side above a full-width table. Without the
  // bound the table's rows also hold text on both sides of the cut, and the zone would swallow the table or abstain.
  const eligible = bound === undefined ? groups : groups.filter((group) => group[0]!.y > bound);
  const banded = eligible.filter(straddles);
  if (banded.length === 0) return undefined;

  // The extent of the zone depends on what gave the cut.
  // With a bound, the cut comes from a painted cell edge and declares the whole band: trimming it to the straddling
  // lines merged the last line of the right block with the first of the left one into a sentence neither block holds.
  // Without a bound, the cut is a statistical gutter and the zone is one contiguous run of lines (`longestRun`), not
  // the envelope of the straddling lines: one stray straddling line at the foot of a page (the axis labels of a
  // chart) stretched the envelope over a full-width paragraph, and the whole page abstained.
  const run =
    bound === undefined
      ? longestRun(groups, banded, spansCut, (group) => inked(group).every(isLeftOf))
      : { lines: eligible, straddling: banded.length };
  const zoneLines = run.lines;
  if (zoneLines.length === 0 || (standsAlone && !standsAloneAsZone(zoneLines, run.straddling, [cut]))) return undefined;
  const top = computeMaximum(zoneLines, (group) => group[0]!.y);
  const bottom = computeMinimum(zoneLines, (group) => group[0]!.y);

  const inZone = (group: readonly T[]): boolean => group[0]!.y >= bottom && group[0]!.y <= top;
  if (groups.some((group) => spansCut(group) && inZone(group))) return undefined;

  const above = groups.filter((group) => group[0]!.y > top);
  const inside = groups.filter(inZone);
  const below = groups.filter((group) => group[0]!.y < bottom);
  // A straddling line is never pulled out of the zone, and its halves are not judged against a column edge: a half
  // misaligned with its column would leave alone, and the line would come out in two places.
  const straddling = new Set(
    inside.filter((group) => inked(group).some(isLeftOf) && inked(group).some((item) => !isLeftOf(item))),
  );
  // A HALF KEEPS THE SPACE ITEMS BETWEEN ITS WORDS: keeping only inked items would drop the document's own spaces, and
  // the line would glue its words. Only the blanks at a half's two ends go — the gutter filler, which separates nothing
  // inside the column.
  const left = inside
    .map((g) => ({ g, half: sideWithoutBlankEnds(g, isLeftOf) }))
    .filter((entry) => entry.half.length > 0);
  const right = inside
    .map((g) => ({ g, half: sideWithoutBlankEnds(g, (item) => !isLeftOf(item)) }))
    .filter((entry) => entry.half.length > 0);

  // A line that crosses the left edge of a column does not belong to that column: a notice centred on the page, its
  // centre right of the cut, sits under both blocks and not in the right one. The discriminant is the column's edge
  // (the most frequent line start, seen at least twice), not the centre of the page: nothing to calibrate.
  // A FRAGMENT CROSSES THE EDGE, not the line's extent. An entry may open with its number BEFORE the column's text edge,
  // a blank between them: measured on the line's extent, the line would cross the edge and its title would be published
  // under the columns. A number that ends before the edge is part of its line; the centred notice above is ONE fragment
  // across the edge, and still leaves. Blank fragments (the gap filler) never decide.
  // The half-line is judged, not the whole line: measured whole, a straddling line always crosses a column edge.
  // The edge does not judge a side that a remaining cut will split again: that side holds several columns, the edge
  // kept was the start of the fullest one, and every line of the others read as crossing it.
  const leftEdge = innerCuts.some((inner) => inner < cut) ? undefined : columnEdge(left.map((entry) => entry.half));
  const rightEdge = innerCuts.some((inner) => inner > cut) ? undefined : columnEdge(right.map((entry) => entry.half));
  const isKept = (entry: { g: T[]; half: T[] }, edge: number | undefined): boolean =>
    straddling.has(entry.g) || !crossesEdge(entry.half, edge);
  const pulled = [
    ...left.filter((entry) => !isKept(entry, leftEdge)),
    ...right.filter((entry) => !isKept(entry, rightEdge)),
  ]
    .map((entry) => entry.half)
    .sort((a, b) => b[0]!.y - a[0]!.y);

  return {
    above,
    left: left.filter((entry) => isKept(entry, leftEdge)).map((entry) => entry.half),
    right: right.filter((entry) => isKept(entry, rightEdge)).map((entry) => entry.half),
    // The lines pulled out go under the zone: that is where they sit on the page.
    below: [...pulled, ...below],
  };
};

/**
 * The page cut into N bands at once, with one zone for all the cuts.
 *
 * Tried then dropped: cutting in two, then cutting the right half again. The second cut applied to what was left,
 * its zone started lower, and a band of columns 2 and 3 still mixed came out that exists only in the way of cutting.
 * A line straddles as soon as it holds text in at least two bands, and crosses as soon as one of its fragments spans
 * any cut. The zone is the run `longestRun` keeps, as for one cut.
 *
 * `undefined`: no straddling line, or a crossing line inside the zone. The caller then reads the page as before: a
 * whole page in one block rather than a partition by guess.
 */
export const splitIntoBands = <T extends PositionedItem>(
  pageItems: readonly T[],
  cuts: readonly number[],
  bound?: number,
  standsAlone = false,
): { above: T[][]; bands: T[][][]; below: T[][] } | undefined => {
  const groups = groupItemsIntoLines(pageItems);
  if (cuts.length === 0 || groups.length === 0) return undefined;
  /** A fragment's band: how many cuts pass left of its middle. */
  const bandOf = (item: T): number => cuts.filter((cut) => item.x + item.width / 2 >= cut).length;
  const crosses = (group: readonly T[]): boolean =>
    inked(group).some((item) => cuts.some((cut) => item.x < cut && item.x + item.width > cut));
  const straddles = (group: readonly T[]): boolean => !crosses(group) && new Set(inked(group).map(bandOf)).size > 1;

  const eligible = bound === undefined ? groups : groups.filter((group) => group[0]!.y > bound);
  const banded = eligible.filter(straddles);
  if (banded.length === 0) return undefined;
  const run =
    bound === undefined
      ? longestRun(groups, banded, crosses, (group) => inked(group).every((item) => bandOf(item) === 0))
      : { lines: eligible, straddling: banded.length };
  const zoneLines = run.lines;
  if (zoneLines.length === 0 || (standsAlone && !standsAloneAsZone(zoneLines, run.straddling, cuts))) return undefined;
  const top = computeMaximum(zoneLines, (group) => group[0]!.y);
  const bottom = computeMinimum(zoneLines, (group) => group[0]!.y);
  const inZone = (group: readonly T[]): boolean => group[0]!.y >= bottom && group[0]!.y <= top;
  if (groups.some((group) => crosses(group) && inZone(group))) return undefined;

  const inside = groups.filter(inZone);
  // A part keeps the document's spaces between its words; only the blanks at its two ends go (the gutter filler).
  const partOf = (group: readonly T[], band: number): T[] =>
    sideWithoutBlankEnds(group, (item) => bandOf(item) === band);
  const bands = Array.from({ length: cuts.length + 1 }, (_, band) =>
    inside.map((group) => partOf(group, band)).filter((part) => part.length > 0),
  );
  return {
    above: groups.filter((group) => group[0]!.y > top),
    bands: bands.filter((band) => band.length > 0),
    below: groups.filter((group) => group[0]!.y < bottom),
  };
};

/** The page's reading segments, each a list of lines: the bands of `readingBands` without their column flag. */
export const readingSegments = <T extends PositionedItem>(
  pageItems: readonly T[],
  cuts: readonly number[],
  bound?: number,
): T[][][] => readingBands(pageItems, cuts, bound).map((segment) => segment.lines);

/** A reading segment, and whether it is a column of the page or full-width text above or below the columns. The
 *  distinction does not change the order: it lets the caller emit a `columns` block rather than a run of paragraphs. */
export interface ReadSegment<T> {
  lines: T[][];
  isColumn: boolean;
  /** Full-width lines of a band that open the columns right after them (the article's title and kicker over its
   *  columns, `readingTree`): published as the first row of their table, across all its cells. */
  capsColumns?: true;
  /** A block set beside the columns that follow or precede it (a sidebar left of an article, `readingTree`): published
   *  as a cell of their table on that side, down all its rows. */
  besideColumns?: "left" | "right";
}

/** The page read in bands on its cuts, top to bottom and left to right (see `readBands`). */
export const readingBands = <T extends PositionedItem>(
  pageItems: readonly T[],
  cuts: readonly number[],
  bound?: number,
  /** True when the call comes from a band already separated: what comes out is a column, even if no remaining cut
   *  splits it. */
  inBand = false,
): ReadSegment<T>[] =>
  readBands(pageItems, cuts, { bound, inBand, standsAlone: false, zonesLeft: { count: MAX_BAND_ZONES_PER_PAGE } });

/** Whether one inked fragment of the page spans the cut: the condition that bounds a zone (`bandedSplit`). */
const crossedByAnyLine = <T extends PositionedItem>(pageItems: readonly T[], cut: number): boolean =>
  pageItems.some((item) => item.text.trim() !== "" && item.x < cut && item.x + item.width > cut);

/** The page read in bands: the zone split on its cuts, what lies above and below read again for further zones. */
const readBands = <T extends PositionedItem>(
  pageItems: readonly T[],
  cuts: readonly number[],
  options: { bound: number | undefined; inBand: boolean; standsAlone: boolean; zonesLeft: { count: number } },
): ReadSegment<T>[] => {
  const { bound, inBand, standsAlone, zonesLeft } = options;
  // A PAGE HOLDS SEVERAL COLUMN ZONES. `longestRun` keeps ONE run of lines between two full-width lines — the one with
  // the most straddling lines; a newspaper page may hold several zones, separated by headlines over two or three
  // columns. What is above and below the zone is read again with the SAME cuts: a further zone is split in turn, the
  // rest stays full-width. Each call removes at least one line, so it ends. Only on the statistical path: a cut bound to
  // a painted cell edge (`bound`) already declares its whole band.
  const remainder = (part: T[][]): ReadSegment<T>[] => {
    if (part.length === 0) return [];
    if (bound !== undefined) return [{ lines: part, isColumn: false }];
    // Past `MAX_BAND_ZONES_PER_PAGE` the rest is published full-width, with no new zone.
    if (zonesLeft.count <= 0) return [{ lines: groupItemsIntoLines(part.flat()), isColumn: false }];
    zonesLeft.count -= 1;
    return readBands(part.flat(), cuts, { bound: undefined, inBand: false, standsAlone: true, zonesLeft });
  };
  // From two cuts on, the page is cut at once (`splitIntoBands`); with one cut, `bandedSplit` keeps its own path
  // (bounds, column edges, lines pulled out of the zone).
  // A cut that nothing crosses splits the page first, over its whole height: a sidebar running down the page beside
  // a headline that spans the other cuts. Cut at once, the page took that headline for the bound of its zone and
  // the sidebar came out in two pieces. Each side is then read on the remaining cuts. Statistical path only: a cut
  // bound to a painted cell (`bound`) already has its band.
  const clean =
    bound === undefined && cuts.length > 1 ? cuts.find((cut) => !crossedByAnyLine(pageItems, cut)) : undefined;
  if (cuts.length > 1 && clean === undefined) {
    const whole = splitIntoBands(pageItems, cuts, bound, standsAlone);
    if (whole !== undefined) {
      return [
        ...remainder(whole.above),
        ...whole.bands.map((lines) => ({ lines, isColumn: true })),
        ...remainder(whole.below),
      ].filter((segment) => segment.lines.length > 0);
    }
  }
  const [first, ...rest] = clean === undefined ? cuts : [clean, ...cuts.filter((cut) => cut !== clean)];
  const split =
    first === undefined ? undefined : bandedSplit(pageItems, first, bound, { standsAlone, innerCuts: rest });
  if (split === undefined) {
    if (rest.length > 0) return readBands(pageItems, rest, options);
    return [{ lines: groupItemsIntoLines(pageItems), isColumn: inBand }];
  }
  // A band already separated is read again on the remaining cuts, never on the one that produced it.
  const deeper = (band: T[][]): ReadSegment<T>[] =>
    rest.length === 0 || band.length === 0
      ? [{ lines: band, isColumn: true }]
      : readBands(band.flat(), rest, { ...options, inBand: true });
  // What sits above a sub-cut is no one's column.
  //
  // The columns of a page do not all start at the same height: one column may open on its title while the next two are
  // still mixed together above their own separation. That zone belongs to NEITHER of the two.
  //
  // TRIED THEN DROPPED: pouring it into the first sub-column, which filled it with one-line paragraphs and put a
  // neighbouring column's title in the middle of its body. It therefore comes out FULL WIDTH, and whatever composes the
  // page does what it wants with it.
  return [...remainder(split.above), ...deeper(split.left), ...deeper(split.right), ...remainder(split.below)].filter(
    (segment) => segment.lines.length > 0,
  );
};

/** How the rows of a table without rules are published (`extractor/pdf-row-forms.ts`): paragraphs in order, or layouts. */
export type RowForm = "paragraphs" | "layouts";

/** A column zone the page columns declared (`columns/page-columns.ts`): its height, and the column lines across it. */
export interface DeclaredZone {
  top: number;
  bottom: number;
  cuts: readonly number[];
  /** Per cut, its pieces top to bottom when it steps (`columns/pdf-zone-tree.ts`); absent: every cut is straight. */
  steps?: readonly (readonly CutStep[] | undefined)[];
  /** Per band, the zones inside it (`columns/pdf-zone-tree.ts`); absent: no band holds zones. */
  inner?: readonly (readonly DeclaredZone[] | undefined)[];
  /** The zone is one row of a zone of rows (`extractor/pdf-row-zones.ts`): the group its rows share. */
  rows?: number;
  /** How the rows of a table without rules are published (`extractor/pdf-row-forms.ts`); absent: as a table. */
  form?: RowForm;
}

/** A row of a zone of rows: its group, the columns of the zone, and the column each of its bands stands in. */
export interface RowPlace {
  group: number;
  width: number;
  columns: readonly number[];
  /** The form of the zone's rows (`DeclaredZone.form`); absent: a table. */
  form?: RowForm;
}

/** One piece of a cut that steps. */
export interface CutStep {
  x: number;
  top: number;
  bottom: number;
}

/**
 * THE PAGE READ ON DECLARED ZONES (04/12/2026). The page columns say where each column zone starts and ends; here no zone
 * is guessed (`longestRun` is not called). A line whose baseline lies in a zone is split by the centre of its fragments
 * into the zone's bands, each band read top to bottom; the lines between, above and below the zones stay full width, in
 * their place. Tried then dropped: handing only the zones' cuts to `readingBands`, which guessed the zone again and left
 * the foot of the booklet p13's right column outside its cell.
 */
export const readingZones = <T extends PositionedItem>(
  pageItems: readonly T[],
  zones: readonly DeclaredZone[],
): ReadSegment<T>[] => {
  if (zones.some((zone) => zone.inner !== undefined)) return readingTree(pageItems, zones);
  const groups = groupItemsIntoLines(pageItems).sort((a, b) => b[0]!.y - a[0]!.y);
  const heads = wordHeads(pageItems);
  const zoneOf = (group: readonly T[]): DeclaredZone | undefined =>
    zones.find((zone) => group[0]!.y <= zone.top && group[0]!.y >= zone.bottom);
  const segments: ReadSegment<T>[] = [];
  const done = new Set<DeclaredZone>();
  let fullWidth: T[][] = [];
  // One walk, top to bottom: a full-width line joins the run in progress; the first line of a zone closes that run and
  // emits the zone's bands at once (all its lines, wherever their neighbours stand).
  for (const group of groups) {
    const zone = zoneOf(group);
    if (zone === undefined) {
      fullWidth.push(group);
      continue;
    }
    if (done.has(zone)) continue;
    done.add(zone);
    if (fullWidth.length > 0) segments.push({ lines: fullWidth, isColumn: false });
    fullWidth = [];
    const inside = groups.filter((line) => zoneOf(line) === zone);
    const order = zone.cuts.map((_, index) => index).sort((a, b) => zone.cuts[a]! - zone.cuts[b]!);
    // A cut that steps stands where its piece at the item's height stands (`columns/pdf-zone-tree.ts`).
    const cutOf = (index: number, y: number): number => {
      const steps = zone.steps?.[index];
      return steps === undefined ? zone.cuts[index]! : cutAt(steps, y);
    };
    // A piece of a word goes where its first piece goes (`extractor/pdf-word-pieces.ts`).
    const bandOf = (piece: T): number => {
      const item = heads.get(piece) ?? piece;
      return order.filter((index) => item.x + item.width / 2 >= cutOf(index, item.y)).length;
    };
    for (let band = 0; band <= order.length; band += 1) {
      const lines = inside
        .map((line) => sideWithoutBlankEnds(line, (item) => bandOf(item) === band))
        .filter((part) => part.length > 0);
      if (lines.length === 0) continue;
      segments.push({ lines, isColumn: true });
    }
  }
  if (fullWidth.length > 0) segments.push({ lines: fullWidth, isColumn: false });
  return segments;
};

/** The band of an item in a zone: how many cuts stand left of its centre, a cut that steps standing where its piece at
 *  the item's height stands (`columns/pdf-zone-tree.ts`). */
const bandIn =
  (zone: DeclaredZone) =>
  (item: PositionedItem): number =>
    zone.cuts.filter((cut, index) => {
      const steps = zone.steps?.[index];
      return item.x + item.width / 2 >= (steps === undefined ? cut : cutAt(steps, item.y));
    }).length;

/** The lines of some items, top first: a line stands at its highest baseline, so a drop cap moved to its head
 *  (`extractor/pdf-lines.ts#liftDropCaps`, on the baseline of the last line it spans) does not send it below the next one. */
const linesOf = <T extends PositionedItem>(items: readonly T[]): T[][] =>
  groupItemsIntoLines(items)
    .map((line) => sideWithoutBlankEnds(line, () => true))
    .filter((line) => line.length > 0)
    // Each line's highest baseline once, never spread in the comparator (`../lib/extent.ts`; review of 06/12/2026).
    .map((line) => ({ line, top: computeMaximum(line, (item) => item.y) }))
    .sort((a, b) => b.top - a.top)
    .map(({ line }) => line);

/**
 * THE PAGE READ ON A ZONE TREE (`columns/pdf-zone-tree.ts`, 06/12/2026). Each item goes to its zone and band BEFORE the lines
 * are grouped: grouped across the whole page, the newspaper's masthead (a 100 pt « Alouette ») took the sidebar's lines
 * at its height for its superscripts, and a drop cap pulled the first lines of two columns below the second. The items
 * outside every zone are read full width, in their place above, between and below the zones; a band that holds zones is
 * read on them, as a page of its own.
 */
function readingTree<T extends PositionedItem>(
  items: readonly T[],
  zones: readonly DeclaredZone[],
  isNested = false,
): ReadSegment<T>[] {
  const sorted = [...zones].sort((a, b) => b.top - a.top);
  const inZone: T[][] = sorted.map(() => []);
  const between: T[][] = Array.from({ length: sorted.length + 1 }, () => []);
  for (const item of items) {
    const at = sorted.findIndex((zone) => item.y <= zone.top && item.y >= zone.bottom);
    if (at >= 0) inZone[at]!.push(item);
    else between[sorted.filter((zone) => zone.bottom > item.y).length]!.push(item);
  }
  const heads = wordHeads(items);
  const segments: ReadSegment<T>[] = [];
  const pushFullWidth = (part: readonly T[], capsColumns: boolean): void => {
    const lines = linesOf(part);
    if (lines.length > 0)
      segments.push({ lines, isColumn: false, ...(capsColumns ? { capsColumns: true as const } : {}) });
  };
  sorted.forEach((zone, at) => {
    // Inside a band, what stands above its columns is their title (the owner, 06/12/2026: « titre et titraille en
    // haut », across the columns' table).
    pushFullWidth(between[at]!, isNested && zone.cuts.length > 0);
    const bandOfItem = bandIn(zone);
    const bandOf = (piece: T): number => bandOfItem(heads.get(piece) ?? piece);
    const main = zone.inner?.findIndex((cell) => cell !== undefined) ?? -1;
    for (let band = 0; band <= zone.cuts.length; band += 1) {
      const mine = inZone[at]!.filter((item) => bandOf(item) === band);
      const nested = zone.inner?.[band];
      if (nested !== undefined) segments.push(...readingTree(mine, nested, true));
      else {
        // Beside a band that holds zones, a band is a block of its own (the newspaper's editorial left of its article):
        // a cell of the article's table on its side, not one of its columns (the owner, 06/12/2026).
        const lines = linesOf(mine);
        if (lines.length === 0) continue;
        if (main < 0) segments.push({ lines, isColumn: true });
        else segments.push({ lines, isColumn: false, besideColumns: band < main ? "left" : "right" });
      }
    }
  });
  pushFullWidth(between[sorted.length]!, false);
  return segments;
}
