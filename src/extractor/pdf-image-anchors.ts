/** Where each large image outside a table sits in the reading order (`readPageWithImages`, banded reading in the
 *  declared order), and the WHOLE-PAGE reading of a tagged page whose chunks break its declared order (`readTaggedPage`, guarded:
 *  a page that reads as one segment keeps its chunked reading).
 *  Also decides what the bands of a page BECOME (`rowBlocks`): a band of N >= 2 columns is one table of one row x N
 *  cells, a band of one column stays prose; the boxed blocks of a cell follow the `framed` option (`BandRendering`).
 *  It asks the PAGE PLAN for every reading (`extractor/pdf-page-plan.ts`) instead of calling the band reader itself: the
 *  plan holds the cuts and records the slices the page is read in.
 *  NOT here: the reading of the bytes themselves
 *  (`extractor/pdf-embedded-images.ts`, `extractor/pdf-source.ts`), nor the
 *  ordering rule, which is `extractor/pdf-region-order.ts`, nor the band reading, which the plan delegates to
 *  `extractor/pdf-bands.ts`, nor frame membership (`extractor/pdf-framed-blocks.ts`). */

import type { IRBlock } from "doc-ir";
import type { IRTable } from "doc-ir/internal";
import { computeMaximum, computeMinimum } from "../lib/extent";
import { findBodySize } from "../layout/heading-sizes";
import { computeImageFrontier as sharedImageFrontier } from "../layout/image-frontier";
import { findAsideFigures } from "./pdf-aside-figures";
import { buildContentsRows } from "./pdf-contents-rows";
import { addPictureCells, cellOfImage, cellOfLines, imageSpan, isSameCell, pictureRows } from "./pdf-zone-images";
import type { ReadSegment } from "./pdf-bands";
import { DEFAULT_FRAMED_BLOCKS, splitFramed, type FramedBlocks } from "./pdf-framed-blocks";
import type { ContainerBox } from "./pdf-line-breaks";
import { groupItemsIntoLines } from "./pdf-lines";
import type { ImageAnchor, ImageCandidate, PageRegion } from "./pdf-model";
import type { PagePlanReader } from "./pdf-page-plan";
import { interleaveRegions, computeReadingOrder } from "./pdf-region-order";
import type { PdfTextRun } from "./pdf-source";

/**
 * READS THE LARGE IMAGES THAT SIT IN THE PAGE'S FLOW, and
 * turns each readable one into an anchor; an unreadable one leaves nothing.
 *
 * The images of a rendered table are NOT given here: `renderPageTables` puts
 * them in their cell, unscanned (`pdf-table-render.ts#renderTableRegion`).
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
  /** Regions the caller already built — the side-by-side tables of `pdf-aside-figures.ts`. They are ordered with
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
const readTaggedPage = (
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
const chunksBreakDeclaredOrder = (chunks: readonly (readonly number[])[]): boolean => {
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

/** What the bands of a page become. `rows`: a band of N >= 2 columns is one table of one row x N cells (`rowBlocks`).
 *  `flow` is the older rendering, used by the scanned page and the tests that pin it: one column, then the next below.
 *  `items` and `item-cells` publish columns of NUMBERED ITEMS as one table row per rank of item (`buildItemRows`); any
 *  other band keeps the one-row table.
 *  Tried and dropped: a page of columns rendered as a page layout (the publisher's wiki degrades a layout inside a tab),
 *  and a whole-page grid. */
export type BandLayout = "rows" | "flow" | "items" | "item-cells";

/** 🔴 WHAT A BAND OF N >= 2 COLUMNS BECOMES BY DEFAULT — `item-cells`: columns of NUMBERED ITEMS become one table row
 *  per rank of item, number and text in their own cells; EVERY OTHER band stays one table of one row x N cells, the
 *  `rows` rendering. `flow` (prose in reading order) stays reachable by `extractPdf`'s `bands`. */
export const DEFAULT_BAND_LAYOUT: BandLayout = "item-cells";

/** What the bands of a page become, and how the boxed blocks of a cell are published. */
export interface BandRendering {
  layout: BandLayout;
  /** The boxed blocks of a column (`pdf-framed-blocks.ts#FramedBlocks`). Absent: the default. */
  framed?: FramedBlocks;
  /** The closed rectangles drawn on the page — the candidate frames. Absent or empty: nothing is framed. */
  frames?: readonly ContainerBox[];
}

/** What `rowBlocks` needs beyond the bands: the frames of the page and the option that says what to do with them, and the
 *  figures that follow a row of bands (`figuresUnder`). */
interface RowExtras {
  readonly framed: FramedBlocks;
  readonly frames: readonly ContainerBox[];
  readonly figuresUnder: (bands: readonly PdfTextRun[][][]) => IRBlock[];
  /** The declared zone a band was read in (`pdf-zone-images.ts#cellOfLines`); undefined on a page without zones. */
  readonly zoneOf?: (band: PdfTextRun[][]) => number | undefined;
  /** The images that take a cell across some of these bands, `from` to `to` (`pdf-zone-images.ts#imageSpan`), highest
   *  first; `figure` gives the image and its caption, and marks it placed. */
  readonly spanned?: (bands: readonly PdfTextRun[][][]) => SpannedFigure[];
}

interface SpannedFigure {
  readonly from: number;
  readonly to: number;
  readonly bottom: number;
  readonly figure: () => IRBlock[];
}

/** What the figures of a column table need: the cuts and the band centres of the page, the overflowing images still to
 *  place, and the figure of an anchor (image and caption in their one-cell table; marks the anchor placed). */
interface FigureContext {
  readonly cuts: readonly number[];
  readonly centres: readonly number[];
  readonly pending: () => ImageAnchor[];
  readonly figure: (a: ImageAnchor) => IRBlock[];
}

/** The centre of each band of the page, between its edges and its cuts. */
const computeBandCentres = (cuts: readonly number[], left: number, right: number): number[] => {
  const edges = [left, ...cuts, right];
  return edges.slice(0, -1).map((edge, i) => (edge + edges[i + 1]!) / 2);
};

/**
 * THE FIGURE UNDER THE TABLE OF ITS OWN ZONE. A photo that covers two of four columns right under an article's title
 * and by-line belongs to that article. Placed under the whole block of columns, it would land at the BOTTOM of the
 * page, after every column block of the chunk, away from its article; placed INSIDE the article's table, as a row that
 * spans the columns above the prose, it would top the prose and leave empty cells with visible borders. The rule: in
 * `rows`, an image that OVERFLOWS its column follows the column table of the zone it belongs to, OUTSIDE it, in the
 * one-cell table as wide as the image (image and caption, `figure`), before the next block of the page. It belongs to a
 * row of bands when it overlaps it in height and covers the CENTRE of a column one of its cells holds (the test
 * `placementOf` already makes; a cell covers the grid columns from its band's left column to the next band's). An image
 * that belongs to no row is placed after the column block of its chunk (`placeLiftedFigures`). Several images under one
 * table: highest first.
 */
const figuresUnder = (
  bands: readonly PdfTextRun[][][],
  { cuts, centres, pending, figure }: FigureContext,
): IRBlock[] => {
  // A cell holding only a picture (`pdf-zone-images.ts#addPictureCells`) has no ink and takes no part.
  const inks = bands.map(filterInked).filter((ink) => ink.length > 0);
  if (inks.length === 0) return [];
  const extent = measureExtent(inks.flat());
  const findColumn = (x: number): number => cuts.filter((cut) => cut <= x).length;
  const starts = inks.map((ink) => findColumn(measureExtent(ink).left));
  const spans = starts.map((start, i) => ({ from: start, to: (starts[i + 1] ?? cuts.length + 1) - 1 }));
  return pending()
    .filter((anchor) => anchor.bottom !== undefined && anchor.top >= extent.bottom && anchor.bottom <= extent.top)
    .sort((first, second) => second.top - first.top)
    .flatMap((anchor) => {
      const covered = centres.flatMap((centre, i) =>
        anchor.xMin <= centre && (anchor.xMax ?? anchor.xMin) >= centre ? [i] : [],
      );
      const isBelonging = spans.some((span) => covered.some((column) => column >= span.from && column <= span.to));
      return isBelonging ? figure(anchor) : [];
    });
};

/** The blocks of the bands of a page, as `bandLayout` says: one table per run of columns (`rows`) or the bands one after
 *  the other (`flow`). */
function renderBands(
  segments: readonly ReadSegment<PdfTextRun>[],
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
  bandLayout: BandLayout,
  cuts: readonly number[],
  extras: RowExtras,
): IRBlock[] {
  const runs = groupBandRuns(segments);
  return bandLayout === "flow"
    ? runs.flatMap((run) => renderFlatRun(run, toBlocks))
    : runs.flatMap((run) => rowBlocks(run, toBlocks, cuts, extras, bandLayout));
}

/** The segments grouped: a run of neighbouring bands, or one full-width block. */
interface BandRun<T> {
  readonly column: boolean;
  readonly bands: T[][][];
  /** The lines over the run's columns (`ReadSegment.capsColumns`): the first row of its table, across all its cells. */
  title?: T[][];
  /** The blocks beside the run's columns (`ReadSegment.besideColumns`): a cell on that side, down all the rows. */
  left?: T[][];
  right?: T[][];
}

/** The segments in runs: neighbouring column bands together, every full-width block on its own; the title over some
 *  columns and the blocks beside them go with them. */
const groupBandRuns = <T>(segments: readonly ReadSegment<T>[]): BandRun<T>[] => {
  const runs: BandRun<T>[] = [];
  let title: T[][] | undefined;
  let left: T[][] | undefined;
  const flush = (): void => {
    if (left !== undefined) runs.push({ column: false, bands: [left] });
    if (title !== undefined) runs.push({ column: false, bands: [title] });
    left = undefined;
    title = undefined;
  };
  for (const segment of segments) {
    const last = runs[runs.length - 1];
    if (segment.besideColumns === "left") {
      flush();
      left = segment.lines;
    } else if (segment.besideColumns === "right") {
      flush();
      if (last !== undefined && last.column && last.right === undefined) last.right = segment.lines;
      else runs.push({ column: false, bands: [segment.lines] });
    } else if (segment.capsColumns === true) {
      if (title !== undefined) runs.push({ column: false, bands: [title] });
      title = segment.lines;
    } else if (segment.isColumn && (title !== undefined || left !== undefined)) {
      runs.push({
        column: true,
        bands: [segment.lines],
        ...(title === undefined ? {} : { title }),
        ...(left === undefined ? {} : { left }),
      });
      title = undefined;
      left = undefined;
    } else if (last !== undefined && last.column && segment.isColumn && last.right === undefined)
      last.bands.push(segment.lines);
    else {
      flush();
      runs.push({ column: segment.isColumn, bands: [segment.lines] });
    }
  }
  flush();
  return runs;
};

/** The blocks of a run read as prose, its title first, then band after band. */
const renderFlatRun = (run: BandRun<PdfTextRun>, toBlocks: (segment: PdfTextRun[][]) => IRBlock[]): IRBlock[] => [
  ...(run.left === undefined ? [] : toBlocks(run.left)),
  ...(run.title === undefined ? [] : toBlocks(run.title)),
  ...run.bands.flatMap(toBlocks),
  ...(run.right === undefined ? [] : toBlocks(run.right)),
];

/**
 * THE BLOCKS OF ONE CELL, AND THE BOXED BLOCKS THAT LEAVE IT. The lines a drawn frame holds (`splitFramed`) become a
 * one-cell table marked `framed` (`lib/ir.ts`): at their place in the cell (`nested`), or handed back in `below` for the
 * caller to publish after the column table. The lines between two frames are read as their own segment: a frame is a
 * block boundary by nature, so the paragraphs around it never cross it. `flat` reads the band whole, as if no frame
 * were drawn.
 */
const renderFramedCell = (
  band: PdfTextRun[][],
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
  { framed, frames }: RowExtras,
): { blocks: IRBlock[]; below: IRBlock[] } => {
  if (framed === "flat" || frames.length === 0) return { blocks: toBlocks(band), below: [] };
  const { rest, groups } = splitFramed(band, frames);
  if (groups.length === 0) return { blocks: toBlocks(band), below: [] };
  const groupByStart = new Map(groups.map((group) => [group.at, group]));
  const restLineAt = new Map(rest.map((entry) => [entry.at, entry.line]));
  const blocks: IRBlock[] = [];
  const below: IRBlock[] = [];
  let run: PdfTextRun[][] = [];
  const closeRun = (): void => {
    if (run.length > 0) blocks.push(...toBlocks(run));
    run = [];
  };
  band.forEach((_, at) => {
    const group = groupByStart.get(at);
    if (group !== undefined) {
      closeRun();
      const table: IRTable = { kind: "table", framed: true, rows: [{ cells: [{ blocks: toBlocks(group.lines) }] }] };
      (framed === "nested" ? blocks : below).push(table);
    }
    const line = restLineAt.get(at);
    if (line !== undefined) run.push(line);
  });
  closeRun();
  return { blocks, below };
};

/** A short marker that can open an item: a number of up to four digits, with an optional `.` or `)`, or a bullet. */
const ITEM_MARKER = /^(?:\(?\d{1,4}[.)]?|[•·▪◦‣–-])$/u;

/** The marker that opens an item on this line: its first inked fragment is a marker, and the next inked fragment stands
 *  at least one em (the marker's font size) to its right — a blank, not a word space. Starting value to calibrate:
 *  the lot numbers of a catalogue stand about three ems from their text; a word space is a quarter to a third of an
 *  em. */
const findItemMarker = (line: readonly PdfTextRun[]): PdfTextRun | undefined => {
  const inked = line.filter((run) => run.text.trim().length > 0);
  const [first, next] = inked;
  if (first === undefined || next === undefined || !ITEM_MARKER.test(first.text.trim())) return undefined;
  return next.x - (first.x + first.width) >= first.fontSize ? first : undefined;
};

/** The lines of a column cut into items at each marker line. Undefined when the column holds inked text before its first
 *  marker, or fewer than two items: it is not a column of items, and the band keeps the one-row table. */
const splitIntoItems = (band: readonly PdfTextRun[][]): PdfTextRun[][][] | undefined => {
  const items: PdfTextRun[][][] = [];
  for (const line of band) {
    if (findItemMarker(line) !== undefined) items.push([line]);
    else if (items.length > 0) items[items.length - 1]!.push(line);
    else if (line.some((run) => run.text.trim().length > 0)) return undefined;
  }
  return items.length >= 2 ? items : undefined;
};

/**
 * COLUMNS OF NUMBERED ITEMS, ONE TABLE ROW PER RANK OF ITEM (an auction catalogue). The k-th item of each column goes in
 * row k, whole: `items` puts it in one cell (its number at the head, then a space), `item-cells` gives the number a cell
 * of its own (number | text). Items pair by RANK, not by height: two items of the same rank may start well apart. A
 * column with fewer items leaves its cells empty. Undefined when one column is not a column of items
 * (`splitIntoItems`).
 */
const buildItemRows = (
  bands: readonly PdfTextRun[][][],
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
  hasOwnMarkerCell: boolean,
): IRTable | undefined => {
  const columns: PdfTextRun[][][][] = [];
  for (const band of bands) {
    const items = splitIntoItems(band);
    if (items === undefined) return undefined;
    columns.push(items);
  }
  const ranks = Math.max(...columns.map((items) => items.length));
  const rows = Array.from({ length: ranks }, (_, rank) => ({
    cells: columns.flatMap((items) => {
      const item = items[rank];
      if (item === undefined) return hasOwnMarkerCell ? [{ blocks: [] }, { blocks: [] }] : [{ blocks: [] }];
      if (!hasOwnMarkerCell) return [{ blocks: toBlocks(item) }];
      const marker = findItemMarker(item[0]!)!;
      const firstLine = item[0]!.filter((run) => run !== marker);
      return [{ blocks: toBlocks([[marker]]) }, { blocks: toBlocks([firstLine, ...item.slice(1)]) }];
    }),
  }));
  return hasOwnMarkerCell
    ? { kind: "table", rows, columnWidths: columns.flatMap(measureItemColumnWidths) }
    : { kind: "table", rows };
};

/** The widths the PDF gives a column of items, number then text, so the number column stays narrow: from the leftmost
 *  marker to the leftmost text, then from there to the rightmost ink. Proportions only: the publisher shares the
 *  table's width by them. */
const measureItemColumnWidths = (items: readonly PdfTextRun[][][]): number[] => {
  let markerLeft = Number.POSITIVE_INFINITY;
  let textLeft = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const marker = findItemMarker(item[0]!)!;
    markerLeft = Math.min(markerLeft, marker.x);
    for (const run of item.flat()) {
      if (run === marker || run.text.trim().length === 0) continue;
      textLeft = Math.min(textLeft, run.x);
      right = Math.max(right, run.x + run.width);
    }
  }
  return [Math.max(1, textLeft - markerLeft), Math.max(1, right - textLeft)];
};

/**
 * A BAND OF N >= 2 COLUMNS IS ONE TABLE OF ONE ROW x N CELLS, one column per cell, blocks in the order the bands are
 * read: a page layout cannot live in a tab of the publisher's wiki, so the columns go in a table.
 * A change of RENDERING only: the bands, their cuts and their order come from `pdf-bands.ts` untouched. What crosses the cut
 * is not a column run and stays outside; a run of ONE band stays flat prose. On purpose this path leaves NO
 * `flattenedGridPages` trace: a single band facing an N-column truth is a reading defect, and the bench must keep
 * counting it `table_missed` — only the one-column REGION of `pdf-table-render.ts` is a decision.
 *
 * Two zones that touch with no full-width line between them arrive as one run: a band whose column does not rise above the
 * previous one's opens the next table, so a table never holds two bands of the same column.
 */
const rowBlocks = (
  run: BandRun<PdfTextRun>,
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
  cuts: readonly number[],
  extras: RowExtras,
  bandLayout: BandLayout = DEFAULT_BAND_LAYOUT,
): IRBlock[] => {
  if (!run.column || run.bands.length < 2) return renderFlatRun(run, toBlocks);
  const findColumn = (lines: PdfTextRun[][]): number => {
    let left = Number.POSITIVE_INFINITY;
    for (const fragment of lines.flat()) if (fragment.text.trim().length > 0 && fragment.x < left) left = fragment.x;
    return cuts.filter((cut) => cut <= left).length;
  };
  return groupIntoRows(run.bands, findColumn, extras.zoneOf).flatMap((bands, row) =>
    renderRow(bands, toBlocks, extras, bandLayout, row === 0 ? run : undefined),
  );
};

/** The bands of a run grouped into table rows: on declared zones, one row per zone; otherwise a band whose column does
 *  not rise above the previous one's opens the next row. */
const groupIntoRows = (
  bands: readonly PdfTextRun[][][],
  findColumn: (lines: PdfTextRun[][]) => number,
  zoneOf?: (band: PdfTextRun[][]) => number | undefined,
): PdfTextRun[][][][] => {
  const rows: PdfTextRun[][][][] = [];
  let previous = Number.POSITIVE_INFINITY;
  let previousZone: number | undefined;
  for (const band of bands) {
    const zone = zoneOf?.(band);
    if (zone !== undefined) {
      if (rows.length > 0 && zone === previousZone) rows[rows.length - 1]!.push(band);
      else rows.push([band]);
      previousZone = zone;
      previous = Number.POSITIVE_INFINITY;
      continue;
    }
    previousZone = undefined;
    const column = findColumn(band);
    if (column > previous) rows[rows.length - 1]!.push(band);
    else rows.push([band]);
    previous = column;
  }
  return rows;
};

/** One row of bands: prose for a single band, a table of numbered items when the layout asks for it and the columns
 *  are items, otherwise one table of one row with the zone title above it; then the figures under it and the boxed
 *  blocks that left their cells. */
const renderRow = (
  bands: PdfTextRun[][][],
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
  extras: RowExtras,
  bandLayout: BandLayout,
  around?: Pick<BandRun<PdfTextRun>, "title" | "left" | "right">,
): IRBlock[] => {
  const above = around?.title === undefined ? [] : toBlocks(around.title);
  const left = around?.left === undefined ? [] : toBlocks(around.left);
  const right = around?.right === undefined ? [] : toBlocks(around.right);
  // The figures under the row are measured on the cells beside it too: a long third column beside two short ones holds
  // the photo under them (`sd-5832532` p3: the iPad, then the page's footer).
  const underRow = (): IRBlock[] =>
    extras.figuresUnder([
      ...(around?.left === undefined ? [] : [around.left]),
      ...bands,
      ...(around?.right === undefined ? [] : [around.right]),
    ]);
  if (bands.length < 2) return [...left, ...above, ...bands.flatMap(toBlocks), ...right];
  const items =
    bandLayout === "items" || bandLayout === "item-cells"
      ? buildItemRows(bands, toBlocks, bandLayout === "item-cells")
      : undefined;
  if (items !== undefined) return [...left, ...above, items, ...right, ...underRow()];
  const contents = buildContentsRows(bands, toBlocks);
  if (contents !== undefined) return [...left, ...above, ...contents, ...right, ...underRow()];
  // An image over more than half of two or more columns: a row of its own under them, one cell across them (the owner,
  // 06/12/2026); the lines under it in those columns make a third row. One such image per row: a second one goes under
  // the table (`figuresUnder`).
  const span = extras.spanned?.(bands)[0];
  const isSpanned = (index: number): boolean => span !== undefined && index >= span.from && index <= span.to;
  const isUnder = (line: readonly PdfTextRun[]): boolean =>
    span !== undefined && line.every((run) => run.y + run.height <= span.bottom + 1);
  const read = bands.map((band, index) =>
    renderFramedCell(isSpanned(index) ? band.filter((line) => !isUnder(line)) : band, toBlocks, extras),
  );
  const under = span === undefined ? [] : bands.slice(span.from, span.to + 1).map((band) => band.filter(isUnder));
  const hasUnder = under.some((lines) => lines.length > 0);
  const depth = span === undefined ? 1 : hasUnder ? 3 : 2;
  const cells = read.map(({ blocks }, index) => ({
    blocks,
    ...(depth > 1 && !isSpanned(index) ? { rowspan: depth } : {}),
  }));
  const spanRows =
    span === undefined
      ? []
      : [
          { cells: [{ blocks: span.figure(), colspan: span.to - span.from + 1 }] },
          ...(hasUnder ? [{ cells: under.map((lines) => ({ blocks: toBlocks(lines) })) }] : []),
        ];
  const title = liftZoneTitle(cells);
  // The figures that overflow a column of this row FOLLOW its table (`figuresUnder`), then the boxed blocks that left
  // their cell (`below`), cell after cell, each in its reading order.
  // The title over the columns: one cell across them, above them; a block beside them: one cell on its side, down both
  // rows (the newspaper's editorial left of its article, under the masthead's height, owner 06/12/2026).
  const sideDepth = depth + (above.length === 0 ? 0 : 1);
  const side = sideDepth === 1 ? {} : { rowspan: sideDepth };
  const leftCell = left.length === 0 ? [] : [{ blocks: left, ...side }];
  const rightCell = right.length === 0 ? [] : [{ blocks: right, ...side }];
  const rows =
    above.length === 0
      ? [{ cells: [...leftCell, ...cells, ...rightCell] }, ...spanRows]
      : [{ cells: [...leftCell, { blocks: above, colspan: cells.length }, ...rightCell] }, { cells }, ...spanRows];
  const table: IRTable = { kind: "table", rows };
  return [...(title === undefined ? [] : [title]), table, ...underRow(), ...read.flatMap(({ below }) => below)];
};

/**
 * THE TITLE THAT OPENS THE FIRST COLUMN STANDS ABOVE THE TABLE WHEN IT CAPS THE WHOLE ZONE: it is taken out of its
 * cell here. A title that sits on the first baseline of the right column is taken by the band reading for column 1's
 * first line; taken out in front of its table, the reading order is the same word for word. But a rule for EVERY
 * document would lift « Introduction » above a page whose columns each open with their own title (« Introduction »
 * left, « Results » right) and break the hierarchy. The discriminant is a fact the code already holds, no threshold: the FIRST block of
 * the neighbouring cell, which shares the title's line. Running text there — the title caps the zone and goes above;
 * another HEADING there — each column has its title, and it stays in its cell. ONE block only, never the whole cell.
 */
const liftZoneTitle = (cells: readonly { blocks: IRBlock[] }[]): IRBlock | undefined => {
  const first = cells[0]!.blocks[0];
  const neighbourFirst = cells[1]?.blocks[0];
  const isZoneTitle =
    first?.kind === "heading" &&
    cells[0]!.blocks.length > 1 &&
    // Running text, as the rule says: a picture opening the neighbour is no running text (04/12/2026, booklet p13).
    neighbourFirst?.kind === "paragraph";
  return isZoneTitle ? cells[0]!.blocks.shift() : undefined;
};

/**
 * WHERE AN IMAGE STANDS AGAINST THE COLUMNS. If every image cut the page at its height before the columns were read, a
 * sidebar — one column running from top to bottom — would come out in slices around a logo and a photo. Three cases,
 * by what the image covers:
 *   within ONE column (crosses no cut)        → in the flow of its column, at its height (`interleaveImages` on the band);
 *   OVERFLOWING its column (crosses a cut,
 *     but not every column)                   → image and caption in a one-cell table as wide as the image, placed in
 *                                               `rows` right UNDER the column table of the zone it belongs to
 *                                               (`figuresUnder`), otherwise below the column block of its chunk
 *                                               (`placeLiftedFigures`);
 *   SPANNING every column (covers the centre
 *     of each band)                           → cuts the page at its height (the median rule).
 * An anchor without a known box keeps the median rule. The caption of a lifted image: the lines right under it, within
 * its width, smaller than the body size, up to the first line that is not. No image is lost: one that found no chunk
 * nor band is published at the end of the page.
 */
type ImagePlacement = "within" | "overflowing" | "spanning";

const placementOf = (
  a: ImageAnchor,
  cuts: readonly number[],
  left: number,
  right: number,
  ink: readonly PdfTextRun[],
): ImagePlacement => {
  if (a.xMax === undefined || a.bottom === undefined || cuts.length === 0) return "spanning";
  // 🔴 NO TEXT AT ITS HEIGHT, NO COLUMN TO BELONG TO: a logo across the cut and above every line would otherwise be
  // published last on the page. An image that no line of text meets in height stands where no column runs: it cuts the
  // page at its height, as a spanning one does.
  const bottom = a.bottom;
  if (!ink.some((run) => run.y + run.height > bottom && run.y < a.top)) return "spanning";
  const [xMin, xMax] = [a.xMin, a.xMax];
  if (!cuts.some((cut) => xMin < cut && xMax > cut)) return "within";
  return computeBandCentres(cuts, left, right).every((centre) => xMin <= centre && xMax >= centre)
    ? "spanning"
    : "overflowing";
};

/** The inked runs of the lines, flattened: blanks left out. */
const filterInked = (lines: readonly (readonly PdfTextRun[])[]): PdfTextRun[] =>
  lines.flat().filter((run) => run.text.trim() !== "");

/** HOW FAR A CAPTION MAY STEP OUT OF ITS IMAGE'S WIDTH, on either side, as a share of that width. Starting value to
 *  calibrate. Measured on one newspaper photo: its caption steps out by 0 and 0.4 %; the column beside it starts 1.7 %
 *  past the photo's edge but runs on to 47 %, and the column before it starts far before the left edge. */
export const MAX_CAPTION_OVERHANG_RATIO = 0.02;

/** THE CAPTION OF A LIFTED IMAGE (the owner, 06/12/2026): the lines right under it, each WHOLE within its width
 *  (`MAX_CAPTION_OVERHANG_RATIO`), in a face apart from the body — another size, or every piece bold or italic — nearest
 *  first, up to the first line that is not. Left, centred or right: no alignment is asked (the owner withdrew it the same
 *  day, `sd-5832532` p1 centres its caption). Starting value to calibrate:
 *   `CAPTION_GAP_SIZES` 2  between the image and the caption, and between two of its lines, in sizes
 *  Before 06/12/2026 it took every fragment within the width smaller than the body, and only stopped at a line of the
 *  body's size: under the portrait of a sidebar set in 8.5 pt beside a 9 pt body, it went down the whole page and took
 *  each short word that fitted the portrait's width (`sd-2479793` p1). A fragment stands no lower than `floor`: the top
 *  of the next image under this one (two stacked images: the upper one would otherwise swallow the lower one's caption). */
const CAPTION_GAP_SIZES = 2;
/** Two sizes this close are one. */
const SAME_SIZE_PT = 0.25;

/** Whether a caption line's face stands apart from the body: every inked piece at another size or in another font, or
 *  every piece of its published paragraphs bold or italic (the paragraph builder knows the weight, a run does not). */
const isFaceApart = (
  ink: readonly PdfTextRun[],
  line: PdfTextRun[],
  body: { size: number; fontId: string | undefined },
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
): boolean => {
  if (ink.every((run) => Math.abs(run.fontSize - body.size) > SAME_SIZE_PT)) return true;
  // Another font than the body's (`sd-5832532` p3: StagSans-Book under a StagSans-Light body, same size, roman).
  if (ink.every((run) => run.fontId !== undefined && run.fontId !== body.fontId)) return true;
  const inlines = toBlocks([line]).flatMap((block) => ("inlines" in block ? block.inlines : []));
  const inked = inlines.filter((inline) => (inline.text ?? "").trim() !== "");
  return (
    inked.length > 0 &&
    inked.every((inline) => inline.marks?.some((mark) => mark === "strong" || mark === "em") === true)
  );
};

const findCaption = (
  anchor: ImageAnchor,
  items: readonly PdfTextRun[],
  body: { size: number; fontId: string | undefined },
  floor: number,
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
): PdfTextRun[][] => {
  if (anchor.bottom === undefined || anchor.xMax === undefined) return [];
  const [bottom, xMin, xMax] = [anchor.bottom, anchor.xMin, anchor.xMax];
  const overhang = (xMax - xMin) * MAX_CAPTION_OVERHANG_RATIO;
  // Every fragment under the image that meets its width: a line that runs past an edge must be seen whole to be refused.
  // Its width itself, not the overhang: a fragment that starts past the image's edge is the next column's, on the same
  // height (`sd-2479793` p1: the right column 4 pt past the photo, its line made the caption's first line overrun).
  const fragments = items.filter(
    (run) =>
      run.text.trim() !== "" &&
      run.y >= floor &&
      run.y + run.height <= bottom + run.fontSize &&
      run.x < xMax &&
      run.x + run.width > xMin,
  );
  const under = groupItemsIntoLines(fragments)
    .map((line) => ({ line, ink: filterInked([line]) }))
    .filter(({ ink }) => ink.length > 0)
    .sort((first, second) => second.ink[0]!.y - first.ink[0]!.y);
  const caption: PdfTextRun[][] = [];
  let above = bottom;
  for (const { line, ink } of under) {
    const top = computeMaximum(ink, (run) => run.y + run.height);
    const size = computeMaximum(ink, (run) => run.fontSize);
    if (above - top > CAPTION_GAP_SIZES * size) break;
    if (ink.some((run) => run.x < xMin - overhang || run.x + run.width > xMax + overhang)) break;
    if (!isFaceApart(ink, line, body, toBlocks)) break;
    caption.push(line);
    above = computeMinimum(ink, (run) => run.y);
  }
  return caption;
};

/** The top edge of the nearest image UNDER `anchor` that shares part of its width — where its caption must stop;
 *  `-Infinity` when there is none. */
const findNextImageTop = (anchor: ImageAnchor, anchors: readonly ImageAnchor[]): number => {
  if (anchor.bottom === undefined || anchor.xMax === undefined) return Number.NEGATIVE_INFINITY;
  let floor = Number.NEGATIVE_INFINITY;
  for (const other of anchors) {
    if (other === anchor || other.xMax === undefined || other.top > anchor.bottom) continue;
    if (other.xMin < anchor.xMax && other.xMax > anchor.xMin && other.top > floor) floor = other.top;
  }
  return floor;
};

/** What a column page is read with: ITS PLAN — which holds the cuts and the bound of a painted cell, and which is
 *  asked for every reading — the rendering of its bands, and its paragraph builder. */
interface ColumnReading {
  readonly plan: PagePlanReader;
  readonly rendering: BandRendering;
  readonly toBlocks: (segment: PdfTextRun[][]) => IRBlock[];
  /** The side-by-side tables already built for this page (`pdf-aside-figures.ts`), to order with the images. */
  readonly figures: readonly PageRegion[];
}

/** THE CAPTION IS ONE PARAGRAPH: its lines were kept because they fit the image's width, and a size change inside
 *  them — a book title in italics a little larger than the caption's body — splits nothing. Paragraphs only: a caption
 *  the builder read otherwise (a heading, a list) is left as it came. */
const mergeCaption = (blocks: readonly IRBlock[]): IRBlock[] => {
  const paragraphs = blocks.filter(
    (block): block is Extract<IRBlock, { kind: "paragraph" }> => block.kind === "paragraph",
  );
  if (paragraphs.length < 2 || paragraphs.length !== blocks.length) return [...blocks];
  // The joining space goes on the piece before, as the paragraph builder does between two lines: a sentence read
  // across the join stays one string.
  const inlines = paragraphs[0]!.inlines.map((inline) => ({ ...inline }));
  for (const paragraph of paragraphs.slice(1)) {
    const last = inlines[inlines.length - 1];
    if (last !== undefined && last.image === undefined && last.marks === undefined) last.text += " ";
    else inlines.push({ text: " " });
    inlines.push(...paragraph.inlines);
  }
  return [{ ...paragraphs[0]!, inlines }];
};

/** The caption of each overflowing image, and the runs no caption claimed (`rest`). */
function findCaptions(
  items: readonly PdfTextRun[],
  anchors: readonly ImageAnchor[],
  overflowing: readonly ImageAnchor[],
  ink: readonly PdfTextRun[],
  toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
): { captions: Map<ImageAnchor, PdfTextRun[][]>; rest: PdfTextRun[] } {
  const charsBySize = new Map<number, number>();
  for (const run of ink) charsBySize.set(run.fontSize, (charsBySize.get(run.fontSize) ?? 0) + run.text.trim().length);
  const charsByFont = new Map<string | undefined, number>();
  for (const run of ink) charsByFont.set(run.fontId, (charsByFont.get(run.fontId) ?? 0) + run.text.trim().length);
  const body = {
    size: findBodySize(charsBySize) ?? 0,
    fontId: [...charsByFont].sort((a, b) => b[1] - a[1])[0]?.[0],
  };
  // Highest image first, so that a fragment claimed by one caption is not offered to the next: it belongs to ONE caption.
  const claimed = new Set<PdfTextRun>();
  const captions = new Map<ImageAnchor, PdfTextRun[][]>();
  for (const anchor of [...overflowing].sort((first, second) => second.top - first.top)) {
    const own = findCaption(
      anchor,
      items.filter((run) => !claimed.has(run)),
      body,
      findNextImageTop(anchor, anchors),
      toBlocks,
    );
    for (const run of own.flat()) claimed.add(run);
    captions.set(anchor, own);
  }
  const captioned = claimed;
  return { captions, rest: items.filter((run) => !captioned.has(run)) };
}

/** The anchors by their placement against the columns, each list in the anchors' order. */
function partitionByPlacement(
  anchors: readonly ImageAnchor[],
  placementOfAnchor: (a: ImageAnchor) => ImagePlacement,
): { spanning: ImageAnchor[]; overflowing: ImageAnchor[]; within: ImageAnchor[] } {
  const spanning: ImageAnchor[] = [];
  const overflowing: ImageAnchor[] = [];
  const within: ImageAnchor[] = [];
  for (const a of anchors) {
    const placement = placementOfAnchor(a);
    switch (placement) {
      case "spanning":
        spanning.push(a);
        break;
      case "overflowing":
        overflowing.push(a);
        break;
      case "within":
        within.push(a);
        break;
      default:
        // An unknown placement goes to no list.
        placement satisfies never;
    }
  }
  return { spanning, overflowing, within };
}

/** A page with column cuts: each image placed by `placementOf`, the bands read through the plan, the figures under
 *  their zone or their chunk, and any image left over at the end. */
function readColumnsWithImages(
  items: readonly PdfTextRun[],
  anchors: readonly ImageAnchor[],
  { plan, rendering, toBlocks, figures }: ColumnReading,
): IRBlock[] {
  const { cuts, zones } = plan;
  const ink = filterInked([items]);
  const left = computeMinimum(ink, (run) => run.x);
  const right = computeMaximum(ink, (run) => run.x + run.width);
  // An image in a declared zone goes to the cell of its centre (`pdf-zone-images.ts`); only the others are placed on the
  // page-wide cuts.
  // The pictures of a zone without text are placed page-wide, side by side in one row (`pictureRows`).
  const rows = pictureRows(zones, anchors, items);
  const placed = rows.anchors;
  // A picture inside zones nested in a band (an article's photo beside the page's sidebar) leaves the table: it goes
  // under it, with its caption (the owner, 06/12/2026, newspaper `sd-2479793` p1: « sors la photo du table, ça sera
  // plus simple »).
  // A picture in such a band but in none of its cells (the iPad under two columns beside a long third, `sd-5832532` p3)
  // leaves too.
  // Where it stands against the columns decides (`imageSpan`): in its cell, in a cell across columns, or out.
  const spans = new Map<ImageAnchor, { zone: number; first: number; last: number }>();
  const lifted = placed.filter((anchor) => {
    if (rows.outOfCells.has(anchor)) return false;
    const where = imageSpan(zones, anchor, left, right);
    if (where.kind === "span") spans.set(anchor, where);
    return where.kind !== "cell";
  });
  const liftedSet = new Set(lifted);
  const inCells = placed.filter(
    (anchor) => !rows.outOfCells.has(anchor) && !liftedSet.has(anchor) && cellOfImage(zones, anchor) !== undefined,
  );
  const inCellsSet = new Set(inCells);
  const partition = partitionByPlacement(
    placed.filter((anchor) => !liftedSet.has(anchor) && !inCellsSet.has(anchor)),
    (a) => placementOf(a, cuts, left, right, ink),
  );
  const { spanning, within } = partition;
  const overflowing = [...partition.overflowing, ...lifted];

  const { captions, rest } = findCaptions(items, placed, overflowing, ink, toBlocks);

  const emitted = new Set<ImageAnchor>();
  /** The empty bands standing for a zone cell that holds only pictures, and those pictures. */
  const pictureCells = new Map<PdfTextRun[][], ImageAnchor[]>();
  /** The image and its caption, and the anchor is placed. */
  const figureBlocks = (anchor: ImageAnchor): IRBlock[] => {
    emitted.add(anchor);
    const caption = captions.get(anchor) ?? [];
    return [...anchor.blocks, ...(caption.length > 0 ? mergeCaption(toBlocks(caption)) : [])];
  };
  // THE FIGURE, OUT OF ITS COLUMNS: image and caption in a one-cell table that takes the image's width at publication
  // (`lib/ir.ts` `width: "image"`), so the caption wraps exactly under the photo.
  const figure = (anchor: ImageAnchor): IRBlock[] => {
    const blocks = figureBlocks(anchor);
    return blocks.some((block) => block.kind === "image")
      ? [{ kind: "table", width: "image", rows: [{ cells: [{ blocks }] }] }]
      : blocks;
  };
  const extras: RowExtras = {
    // Inside declared zones a cell is read whole: a boxed block (a Canva page draws every text block in a box) neither
    // leaves its cell nor splits it, and the cell's pictures go in at their height (04/12/2026, booklet p13: one small
    // table per boxed block, the pictures in the first one).
    framed: zones.length > 0 ? "flat" : (rendering.framed ?? DEFAULT_FRAMED_BLOCKS),
    ...(zones.length > 0
      ? {
          zoneOf: (band: PdfTextRun[][]) => {
            const alone = pictureCells.get(band)?.[0];
            return (alone === undefined ? cellOfLines(zones, band) : cellOfImage(zones, alone))?.zone;
          },
        }
      : {}),
    frames: rendering.frames ?? [],
    spanned: (bands) => {
      const cells = bands.map((band) => cellOfLines(zones, band));
      return [...spans]
        .filter(([anchor]) => !emitted.has(anchor) && anchor.bottom !== undefined)
        .sort(([first], [second]) => second.top - first.top)
        .flatMap(([anchor, span]) => {
          const columns = cells.flatMap((cell, index) =>
            cell?.zone === span.zone && cell.band >= span.first && cell.band <= span.last ? [index] : [],
          );
          const from = columns[0];
          const to = columns.at(-1);
          const isWhole = from !== undefined && to !== undefined && to > from && columns.length === to - from + 1;
          return isWhole ? [{ from, to, bottom: anchor.bottom!, figure: () => figureBlocks(anchor) }] : [];
        });
    },
    figuresUnder: (bands) =>
      figuresUnder(bands, {
        cuts,
        centres: computeBandCentres(cuts, left, right),
        pending: () => overflowing.filter((anchor) => !emitted.has(anchor)),
        figure,
      }),
  };
  const findBand = (x: number): number => cuts.filter((cut) => cut <= x).length;
  const overlaps = (anchor: ImageAnchor, lines: readonly (readonly PdfTextRun[])[]): boolean => {
    const bandInk = filterInked(lines);
    if (bandInk.length === 0 || anchor.bottom === undefined) return false;
    const top = computeMaximum(bandInk, (run) => run.y + run.height);
    const bottom = computeMinimum(bandInk, (run) => run.y);
    return anchor.top >= bottom && anchor.bottom <= top;
  };
  // A lifted image goes BELOW the column block of the chunk its height falls in, highest first: by default a
  // picture and its caption go under the table they are taken out of.
  const placeLiftedFigures = (chunk: readonly PdfTextRun[]): IRBlock[] =>
    overflowing
      .filter((anchor) => !emitted.has(anchor) && overlaps(anchor, [chunk]))
      .sort((first, second) => second.top - first.top)
      .flatMap(figure);
  // An image within one column joins the flow of the band of that column it overlaps.
  const toBlocksWithImages = (lines: PdfTextRun[][]): IRBlock[] => {
    const alone = pictureCells.get(lines);
    if (alone !== undefined) return alone.filter((anchor) => !emitted.has(anchor)).flatMap(figureBlocks);
    const bandInk = filterInked(lines);
    const cell = cellOfLines(zones, lines);
    const mine =
      bandInk.length === 0
        ? []
        : [
            ...within.filter(
              (anchor) =>
                !emitted.has(anchor) &&
                findBand(anchor.xMin) === findBand(computeMinimum(bandInk, (run) => run.x)) &&
                overlaps(anchor, lines),
            ),
            ...inCells.filter((anchor) => !emitted.has(anchor) && isSameCell(cellOfImage(zones, anchor), cell)),
          ];
    if (mine.length === 0) return toBlocks(lines);
    for (const anchor of mine) emitted.add(anchor);
    return interleaveImages(lines.flat(), mine, (runs) => toBlocks(groupItemsIntoLines(runs)));
  };
  const readChunk = (chunk: readonly PdfTextRun[]): IRBlock[] => {
    // The columns are read first: `within` images are emitted there, and `placeLiftedFigures` then takes what is left.
    const pending = inCells.filter((anchor) => !emitted.has(anchor));
    const { segments, pictures } = addPictureCells(plan.bands(chunk), zones, pending);
    for (const [band, anchorsOfCell] of pictures) pictureCells.set(band, anchorsOfCell);
    const columns = renderBands(segments, toBlocksWithImages, rendering.layout, cuts, extras);
    return [...columns, ...placeLiftedFigures(chunk)];
  };
  const out = interleaveImages(rest, spanning, readChunk, figures);
  const forgotten = [...overflowing, ...within, ...inCells].filter((anchor) => !emitted.has(anchor)).flatMap(figure);
  return [...out, ...forgotten];
}

/**
 * A PAGE WITHOUT A TABLE: the images and the reading in bands, inside each vertical chunk the images cut. Exported to pin the
 * reading order without a fixture.
 *
 * ON A TAGGED PAGE (`declaredRank` defined) whose chunked reading BREAKS the declared order across chunks (an icon in the middle of a
 * table row), the page is read whole in the declared order and each image stands between two blocks (`readTaggedPage`). A tagged
 * page whose chunked reading already follows the declared order keeps its output unchanged.
 * KNOWN LIMIT, ugly but written, for every page that keeps the chunked reading: the images cut the page by height BEFORE
 * the column cut. An image in the left column also cuts the right column, and the reading order gets mixed up
 * (`pdf-block-images.test.ts`).
 */
export function readPageWithImages(
  items: readonly PdfTextRun[],
  anchors: readonly ImageAnchor[],
  /** 🔴 THE PAGE'S PLAN (`extractor/pdf-page-plan.ts`), built once per page. Every reading of this page goes
   *  through it — it holds the column cuts and the bound of a painted cell, and it records each slice the page is
   *  read in. Nothing here asks `pdf-bands.ts` directly. */
  plan: PagePlanReader,
  /** 🔴 WHAT THE PAGE'S BANDS BECOME (`BandLayout`) and their framed blocks.
   *  ⚠️ WRITTEN LIMIT: no effect on a TAGGED page, which keeps its reading in the declared order. */
  rendering: BandRendering,
  /** The blocks of a segment. `movesSideBlocks: false` when the segment is read as a table cell (text beside a picture):
   *  no small block moves below its neighbours there (`pdf-side-blocks.ts`). */
  toBlocks: (segment: PdfTextRun[][], reading?: { readonly movesSideBlocks: boolean }) => IRBlock[],
  /** The rank the document's own structure tree gives a cycle, when the page
   *  is tagged and its tree accounts for all of its text — see
   *  `./pdf-reading-order`. Absent on every untagged page, which is most of
   *  them, and the reading is then purely geometric. */
  declaredRank?: (item: PdfTextRun) => number | undefined,
): IRBlock[] {
  // A picture with text beside it is a cell, not an insertion point: inserted between two lines, it cuts a sentence
  // that runs along its whole height, and no frontier value changes that. It becomes a two-cell row with the text it
  // runs along. Both paths go through here, so a tagged page is treated like any other.
  // Text beside a picture is published as a table row: read there as a table cell.
  // Inside a declared column zone the columns already say what stands side by side: no « picture | text » row there.
  const outsideZones = anchors.filter((anchor) => cellOfImage(plan.zones, anchor) === undefined);
  const aside = findAsideFigures(items, outsideZones, (segment) => toBlocks(segment, { movesSideBlocks: false }));
  plan.recordAsides(
    aside.figures.map(({ anchor, lines }) => ({
      picture: {
        top: anchor.top,
        xMin: anchor.xMin,
        ...(anchor.bottom === undefined ? {} : { bottom: anchor.bottom }),
        ...(anchor.xMax === undefined ? {} : { xMax: anchor.xMax }),
      },
      runs: lines.flat(),
    })),
  );
  const flow = aside.taken.size === 0 ? items : items.filter((run) => !aside.taken.has(run));
  const free =
    aside.figures.length === 0
      ? anchors
      : anchors.filter((anchor) => !aside.figures.some((asideFigure) => asideFigure.anchor === anchor));
  const figures = aside.figures.map((asideFigure) => asideFigure.region);
  // A page with declared column zones is read on them, tagged or not (04/12/2026): the zones come from what is visible,
  // and a tag tree does not say which blocks stand side by side. Written limit: inside a cell the order is top to
  // bottom, not the declared one.
  if (declaredRank === undefined || plan.zones.length > 0)
    return readColumnsWithImages(flow, free, { plan, rendering, toBlocks, figures });
  // ONE pass on a tagged page, blocks built as we go: deciding the rewrite needs only the ranks, but `interleaveImages`
  // redoes the whole page geometry (visual lines, gutters, frontiers) on a second call, and the page that KEEPS its
  // chunked reading — the common case — would pay that twice for a byte-identical output. The rewrite is the rare case,
  // so it is the one that pays: its chunked blocks are built, then dropped.
  const chunkRanks: number[][] = [];
  const chunked = interleaveImages(
    flow,
    free,
    (chunk) => {
      const read = plan.declared(chunk, declaredRank);
      chunkRanks.push(computeLineRanks(read, declaredRank));
      return read.flatMap((segment) => toBlocks(segment));
    },
    figures,
  );
  if (!chunksBreakDeclaredOrder(chunkRanks)) {
    return chunked;
  }
  const whole = plan.declaredWholePage(flow, declaredRank);
  // ONE-SEGMENT GUARD: when the page read WHOLE is a single segment, the chunked text is the same text in the same
  // order — the rank inversion that triggered us is an artifact of the image cuts themselves — so the declared-order
  // rewrite can only LOSE the image interleaving (two labels merged into one paragraph, two screenshots swapped).
  // Measured populations: the one damaged page reads as 1 segment; every repaired page reads as 4 segments or more.
  // The chunked reading stays.
  if (whole.length < 2) {
    return chunked;
  }
  // ⚠️ The side-by-side tables are already built: the whole-page rewrite publishes them after the text, as it does
  // for any region it was not given. Their lines are out of `flow`, so nothing is published twice.
  return [...readTaggedPage(whole, free, toBlocks), ...figures.flatMap((region) => region.blocks)];
}

/** The extent of a line's inked items, by LOOP: a spread (`Math.max(...items)`) throws « Maximum call stack size exceeded »
 *  past the engine's argument limit, and a hostile page may draw one line of that many items. */
const measureExtent = (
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
const computeLineRanks = (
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
