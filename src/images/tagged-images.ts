/** WHERE THE LARGE IMAGES OF A PAGE STAND IN ITS READING ORDER: each readable image becomes an anchor
 *  (`placeImages`), an ordering region (`createImageRegion`), interleaved with the text of a page with no table
 *  (`interleaveImages`); on a TAGGED page, the text is read once in the declared order and each image slides to the
 *  nearest block boundary (`readTaggedPage`), unless the chunked reading keeps the declared order
 *  (`chunksBreakDeclaredOrder`).
 *  NOT here: what the bands of a page become and the banded reading (`page-plan/pdf-image-anchors.ts`), the ordering
 *  rule (`./pdf-region-order.ts`). Out of `pdf-image-anchors.ts` on 10/12/2026, when image anchoring became a module.
 *  Called by: `page-plan/pdf-image-anchors.ts`, `extractor/pdf.ts`. */
import type { IRBlock } from "doc-ir";
import { computeImageFrontier as sharedImageFrontier } from "./image-frontier";
import type { ImageAnchor, ImageCandidate, PageRegion } from "../extractor/pdf-model";
import { computeReadingOrder, interleaveRegions } from "./pdf-region-order";
import type { PdfTextRun } from "../extractor/pdf-source";

/**
 * READS THE LARGE IMAGES THAT SIT IN THE PAGE'S FLOW, and
 * turns each readable one into an anchor; an unreadable one leaves nothing.
 *
 * The images of a rendered table are NOT given here: `renderPageTables` puts
 * them in their cell, unscanned (`tables/render/pdf-table-render.ts#renderTableRegion`).
 */
export function placeImages(candidates: readonly ImageCandidate[]): ImageAnchor[] {
  return candidates.flatMap((candidate) => {
    const blocks = candidate.read();
    return blocks === undefined
      ? []
      : [{ top: candidate.top, bottom: candidate.bottom, xMin: candidate.xMin, xMax: candidate.xMax, blocks }];
  });
}

/** An image as an ordering region: a null band, its frontier at the median. An anchor with no known `bottom` takes
 *  its top edge as frontier: no height is assumed that was not measured. */
export const createImageRegion = (a: ImageAnchor): PageRegion => ({
  top: a.top,
  bottom: a.top,
  xMin: a.xMin,
  blocks: a.blocks,
  consumesBand: false,
  orderAt: a.bottom === undefined ? a.top : (a.top + a.bottom) / 2,
  ...(a.bottom !== undefined && a.xMax !== undefined
    ? { box: { top: a.top, bottom: a.bottom, xMin: a.xMin, xMax: a.xMax } }
    : {}),
});

/**
 * Inserts the images in the vertical order of a page with no table: the special case of `interleaveRegions`. No line
 * is dropped; the order is decided at the image's median.
 *
 * `bottom` stays equal to `top`: an image consumes no band, otherwise the lines set over it would be dropped. Only
 * `orderAt` carries the median.
 */
export function interleaveImages(
  items: readonly PdfTextRun[],
  anchors: readonly ImageAnchor[],
  prose: (items: PdfTextRun[]) => IRBlock[],
  /** Regions the caller already built — the side-by-side tables of `page-plan/pdf-aside-figures.ts`. They are ordered with
   *  the images, by the same rule, so a page carrying both keeps one reading order. */
  extra: readonly PageRegion[] = [],
): IRBlock[] {
  return interleaveRegions(items, [...anchors.map(createImageRegion), ...extra], prose);
}

/** A text line of a rendered segment, with its geometry (non-blank items only: a blank has height 0). */
interface PlacedLine {
  /** Index of the rendered segment that holds the line, and of the line inside it. */
  readonly segment: number;
  readonly line: number;
  readonly middle: number;
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/** A place between two lines: `at` lines of segment `segment` come before it (`at` = 0 is the start of the segment). */
interface Cut {
  readonly segment: number;
  readonly at: number;
}

/** The lines of the rendered segments in reading order. A line of blanks only is left out. */
const listPlacedLines = (read: readonly PdfTextRun[][][]): PlacedLine[] =>
  read.flatMap((segment, segmentIndex) =>
    segment.flatMap((line, lineIndex) => {
      const ink = line.filter((run) => run.text.trim() !== "");
      if (ink.length === 0) return [];
      return [
        {
          segment: segmentIndex,
          line: lineIndex,
          ...measureExtent(ink),
        },
      ];
    }),
  );

/** The nearest line (by middle) at or above `median`, the first in reading order on a tie; `undefined` when none. */
const findNearestAbove = (lines: readonly PlacedLine[], median: number): PlacedLine | undefined =>
  lines.reduce<PlacedLine | undefined>(
    (best, line) =>
      line.middle >= median && (best === undefined || line.middle - median < best.middle - median) ? line : best,
    undefined,
  );

/**
 * WHERE AN IMAGE WANTS TO STAND ON A TAGGED PAGE, as a place between two lines:
 *  - lines the image COVERS on both sides of its median (a background, a banner): before the first covered line
 *    (`sharedImageFrontier`); `retreat` is true;
 *  - else after its reference line: the nearest line above its median that overlaps it in width (its own column), else the nearest
 *    above in any column; an anchor without a box takes the all-columns rule;
 *  - no line above at all: before all the text.
 * `retreat` says which way to go when the wanted place would cut a paragraph, a list or a heading: before the segment (true) or after it.
 */
const findWantedCut = (anchor: ImageAnchor, lines: readonly PlacedLine[]): { cut: Cut; retreat: boolean } => {
  const median = anchor.bottom === undefined ? anchor.top : (anchor.top + anchor.bottom) / 2;
  const { bottom, xMax } = anchor;
  const cutAfter = (line: PlacedLine): { cut: Cut; retreat: boolean } => ({
    cut: { segment: line.segment, at: line.line + 1 },
    retreat: false,
  });
  if (bottom !== undefined && xMax !== undefined) {
    const covered = lines.filter((line) => line.bottom >= bottom && line.top <= anchor.top);
    if (sharedImageFrontier(median, anchor.top, covered) !== median) {
      return { cut: { segment: covered[0]!.segment, at: covered[0]!.line }, retreat: true };
    }
    const sameColumn = findNearestAbove(
      lines.filter((line) => Math.min(line.right, xMax) - Math.max(line.left, anchor.xMin) > 0),
      median,
    );
    if (sameColumn !== undefined) return cutAfter(sameColumn);
  }
  const reference = findNearestAbove(lines, median);
  return reference === undefined ? { cut: { segment: 0, at: 0 }, retreat: true } : cutAfter(reference);
};

/** What `settleCut` remembers across the anchors of one page: the blocks of each whole segment, the segments that read
 *  as ONE block (no interior boundary to look for), and the boundary answers already computed. */
interface SettleCache {
  readonly whole: Map<number, string>;
  readonly single: Set<number>;
  readonly boundaries: Map<string, boolean>;
}
/**
 * A place INSIDE a segment is kept only when it falls on a block boundary: reading the two halves apart gives exactly the blocks of
 * the whole (`toBlocks`), so no paragraph, list or heading is cut. WRITTEN LIMIT: each cut is verified as a PAIRWISE split of the
 * whole segment; with TWO cuts in one segment the rendering composes three slices, which is only proven for a SLICE-LOCAL block
 * builder (ours groups by the gaps inside the slice, so it is one); a context-sensitive builder would need a composed check across
 * all cuts of the segment — not written. Otherwise the image goes to the NEAREST such boundary in the direction its rule names
 * (forward after its reference line, back before its first covered line), else to the end of the segment (or its start). Without
 * the boundary test, a tagged page read as ONE segment would push all its images to the end of the page; without the nearest
 * boundary, an image whose reference line sits inside a paragraph would go to the end of the segment, behind the labels of its
 * own column.
 */
const settleCut = (
  read: readonly PdfTextRun[][][],
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
  cache: SettleCache,
  { cut, retreat }: { cut: Cut; retreat: boolean },
): Cut => {
  const lines = read[cut.segment];
  if (lines === undefined || cut.at <= 0) return cut;
  if (cut.at >= lines.length) return { segment: cut.segment + 1, at: 0 };
  const { whole, single, boundaries } = cache;
  if (!whole.has(cut.segment)) {
    const blocks = toBlocks(lines);
    whole.set(cut.segment, JSON.stringify(blocks));
    // A segment that reads as ONE block has no interior boundary at all (any split gives two blocks or more): the scan
    // below would walk every line for nothing, two `toBlocks` runs a step.
    if (blocks.length <= 1) single.add(cut.segment);
  }
  if (single.has(cut.segment)) return segmentEdge(cut.segment, retreat);
  // Boundary answers are MEMOIZED across anchors: each test costs two toBlocks runs of the segment, and several anchors
  // walk the same indexes — without the cache a long segment costs O(anchors x lines^2) toBlocks runs.
  const isBoundary = (at: number): boolean => {
    const key = `${cut.segment}:${at}`;
    const cached = boundaries.get(key);
    if (cached !== undefined) return cached;
    const answer =
      JSON.stringify([...toBlocks(lines.slice(0, at)), ...toBlocks(lines.slice(at))]) === whole.get(cut.segment);
    boundaries.set(key, answer);
    return answer;
  };
  const step = retreat ? -1 : 1;
  for (let at = cut.at; at > 0 && at < lines.length; at += step)
    if (isBoundary(at)) return { segment: cut.segment, at };
  return segmentEdge(cut.segment, retreat);
};

/** The place before the segment (`retreat`) or after it, which is the start of the next. */
const segmentEdge = (segment: number, retreat: boolean): Cut =>
  retreat ? { segment, at: 0 } : { segment: segment + 1, at: 0 };

/** A TAGGED page: the text of the WHOLE page is read in the declared order once, the images are then slid between its blocks. */
export const readTaggedPage = (
  read: readonly PdfTextRun[][][],
  anchors: readonly ImageAnchor[],
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
): IRBlock[] => {
  const lines = listPlacedLines(read);
  const cache: SettleCache = { whole: new Map(), single: new Set(), boundaries: new Map() };
  // Several images in one place: bands from top to bottom, each band from left to right (`computeReadingOrder`, as for an untagged page).
  const byPlace = new Map<string, PageRegion[]>();
  const placeKey = (cut: Cut): string => `${cut.segment}:${cut.at}`;
  for (const anchor of anchors) {
    const place = settleCut(read, toBlocks, cache, findWantedCut(anchor, lines));
    byPlace.set(placeKey(place), [...(byPlace.get(placeKey(place)) ?? []), createImageRegion(anchor)]);
  }
  const imagesAt = (segment: number, at: number): IRBlock[] =>
    computeReadingOrder(byPlace.get(placeKey({ segment, at })) ?? [])
      .flat()
      .flatMap((region) => region.blocks);
  const out: IRBlock[] = [];
  read.forEach((linesOfSegment, segment) => {
    const cutIndexes = cutIndexesOf(byPlace, segment);
    cutIndexes.forEach((at, i) => {
      out.push(...imagesAt(segment, at));
      out.push(...toBlocks(linesOfSegment.slice(at, cutIndexes[i + 1] ?? linesOfSegment.length)));
    });
  });
  out.push(...imagesAt(read.length, 0));
  return out;
};

/** Where segment `segment` is cut: its start, then every place an image settled in it, in ascending order. */
const cutIndexesOf = (byPlace: ReadonlyMap<string, PageRegion[]>, segment: number): number[] =>
  [
    ...new Set([
      0,
      ...[...byPlace.keys()].flatMap((key) => (key.startsWith(`${segment}:`) ? [Number(key.split(":")[1])] : [])),
    ]),
  ].sort((first, second) => first - second);

/**
 * Does the chunked reading put a ranked line BEFORE a line of a later chunk that the document declares earlier? `chunks` holds, per
 * chunk in reading order, the declared rank of each of its lines (the lowest rank of its items; lines with no rank are left out).
 */
export const chunksBreakDeclaredOrder = (chunks: readonly (readonly number[])[]): boolean => {
  let highestBefore = Number.NEGATIVE_INFINITY;
  for (const ranks of chunks) {
    if (ranks.length === 0) continue;
    // Loops, never `Math.min(...ranks)`: one entry per ranked LINE, so a hostile page with many lines would spread past
    // the argument limit and throw « Maximum call stack size exceeded ».
    let lowest = Number.POSITIVE_INFINITY;
    let highest = Number.NEGATIVE_INFINITY;
    for (const rank of ranks) {
      if (rank < lowest) lowest = rank;
      if (rank > highest) highest = rank;
    }
    if (lowest < highestBefore) return true;
    if (highest > highestBefore) highestBefore = highest;
  }
  return false;
};

/** The extent of a line's inked items, by LOOP: a spread (`Math.max(...items)`) throws « Maximum call stack size exceeded »
 *  past the engine's argument limit, and a hostile page may draw one line of that many items. */
export const measureExtent = (
  ink: readonly PdfTextRun[],
): { middle: number; top: number; bottom: number; left: number; right: number } => {
  let middle = Number.NEGATIVE_INFINITY;
  let top = Number.NEGATIVE_INFINITY;
  let bottom = Number.POSITIVE_INFINITY;
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  for (const run of ink) {
    if (run.y + run.height / 2 > middle) middle = run.y + run.height / 2;
    if (run.y + run.height > top) top = run.y + run.height;
    if (run.y < bottom) bottom = run.y;
    if (run.x < left) left = run.x;
    if (run.x + run.width > right) right = run.x + run.width;
  }
  return { middle, top, bottom, left, right };
};
/** The declared rank of each ranked line of the segments, in reading order (the lowest rank among its items). */
export const computeLineRanks = (
  read: readonly PdfTextRun[][][],
  rankOf: (item: PdfTextRun) => number | undefined,
): number[] =>
  read.flat().flatMap((line) => {
    // By LOOP, never `Math.min(...ranks)`: one argument per ITEM of the line (same crash as `chunksBreakDeclaredOrder`).
    let lowest = Number.POSITIVE_INFINITY;
    for (const item of line) {
      const rank = rankOf(item);
      if (rank !== undefined && rank < lowest) lowest = rank;
    }
    return lowest === Number.POSITIVE_INFINITY ? [] : [lowest];
  });
