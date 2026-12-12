/** The single entry point to a page's geometry, and the record of what that geometry gave: the column cuts the page is
 *  read on, and the SLICES it is read in — one per call of the reader, in reading order, each with the segments it
 *  produced. It decides nothing of its own beyond seating the drop caps of each column (`seatDropCaps`), and delegates
 *  the reading to `reading/pdf-bands.ts` and `reading/pdf-reading-order.ts`.
 *
 *  It is a RECORDER, not a precomputation: a page is not read whole, so the plan is filled BY the one reading that
 *  already happens, slice by slice (the reason is at `createPagePlanReader`). It also carries the page's large pictures, and
 *  reads none of them.
 *  ⚠️ WRITTEN LIMIT: the plan only knows the pictures the DETECTOR kept. A masked image that never becomes a candidate
 *  is on no plan.
 *  NOT here: which cut a page takes (`columns/pdf-column-cut.ts`), where a cut comes from (`columns/gutter.ts`,
 *  `tables/detect/pdf-table-detector.ts`), the band reading itself (`reading/pdf-bands.ts`), the declared-order rewrite
 *  (`reading/pdf-reading-order.ts`), nor who carves the slices (`images/pdf-region-order.ts`). */

import { computeMaximum, computeMinimum } from "../util";

import { readingBands, readingSegments, readingZones } from "../reading";
import type { DeclaredZone, ReadSegment } from "../model";
import type { ColumnCut } from "../columns";
import { inkOfLine, isCapSizeOver, isDropCap, isOverhungBy, type LineInk } from "../lines";
import type { ImageCandidate } from "../model";
import { segmentsInDeclaredOrder } from "../reading";
import type { PdfTextRun } from "../extractor/pdf-source";

/** Where one reading segment stands on the page, on BOTH axes. All four absent when it carries no inked item. */
export interface SegmentExtent {
  readonly top: number | undefined;
  readonly bottom: number | undefined;
  readonly left: number | undefined;
  readonly right: number | undefined;
}

/** One stretch of a page read on its own. A page no image crosses has exactly ONE, which covers it. */
export interface PageSlice {
  /** The items the reader handed over, in the order it handed them. */
  readonly items: readonly PdfTextRun[];
  /** The slice's extent, OBSERVED on its items; both absent when it carries none. */
  readonly top: number | undefined;
  readonly bottom: number | undefined;
  /** ⚠️ EXACTLY ONE of the two is set — a slice is read either on the geometry or in the order the document
   *  declares, never both (`pdf-page-plan.test.ts`). The bands of a slice read geometrically. */
  readonly bands?: readonly ReadSegment<PdfTextRun>[];
  /** The segments of a slice of a TAGGED page, put back in the declared order. No column flag: the rewrite cuts and
   *  merges segments, so none of the geometric ones survives whole. */
  readonly declared?: readonly PdfTextRun[][][];
  /** Where each segment of this slice stands, in reading order — same length as `bands` or `declared`. The plan
   *  said where a slice begins and ends VERTICALLY and nothing horizontally; without x one cannot say « this line
   *  is within the picture's width », which is the test that tells a caption from a line of prose. */
  readonly extents: readonly SegmentExtent[];
  /** ⚠️ WRITTEN LIMIT — this slice is the WHOLE page, read again. A tagged page whose chunks break its declared
   *  order is re-read in one piece, and the reader then keeps ONE of the two readings
   *  (`pdf-image-anchors.ts#readPageWithImages`, one-segment guard). The plan records both, in the order they
   *  happened, and does not say which one published. */
  readonly isWholePage?: true;
}

/** A large picture of the page: the room it takes, and whether its pixels were obtained. */
export interface PicturePlace {
  readonly top: number;
  readonly bottom: number;
  readonly xMin: number;
  readonly xMax: number;
  /** The column band it stands in, by its x range; `undefined` when it crosses a cut, or when the page has none.
   *  ⚠️ NOT the read segment it belongs to — that is a decision the plan does not take. */
  readonly band: number | undefined;
  /** `true` when `ImageCandidate.read()` gave blocks, `false` when it gave nothing — the place is taken and the
   *  pixels are missing — and `undefined` when nobody read it: its image went into a rendered cell, unscanned
   *  (`tables/render/pdf-table-render.ts#renderTableRegion`). */
  readonly isReadable: boolean | undefined;
}

/** A drop cap of the page, and the line it should open INSIDE its own column. */
export interface DropCapPlace {
  readonly letter: string;
  readonly x: number;
  readonly y: number;
  readonly fontSize: number;
  /** Where it stands: the slice, then the read segment inside that slice. */
  readonly slice: number;
  readonly segment: number;
  /** The index, in that segment, of the highest line it opens, after the plan seated it (`seatDropCaps`). `undefined`
   *  when it overhangs none of its column's lines. */
  readonly opensLine: number | undefined;
}

export interface PagePlan {
  readonly cuts: readonly number[];
  /** The ordinate above which the cuts hold (`ColumnCut.above`); absent when they hold on the whole page. */
  readonly bound: number | undefined;
  readonly slices: readonly PageSlice[];
  /** The page's large pictures, in the order the page offered them. The plan carries them and reads none of them. */
  readonly pictures: readonly PicturePlace[];
  /** The drop caps found in the slices, in reading order. Carried, never read. */
  readonly dropCaps: readonly DropCapPlace[];
  /** Each picture with the text read beside it (`pdf-aside-figures.ts`), one pair per table row the page publishes,
   *  in the order the page takes them: carried so that a drawing of the page shows them (01/12/2026). Never read. */
  readonly asides: readonly AsidePlace[];
}

/** A picture and the runs of the text read beside it. */
export interface AsidePlace {
  readonly picture: { readonly top: number; readonly bottom?: number; readonly xMin: number; readonly xMax?: number };
  readonly runs: readonly PdfTextRun[];
}

export interface PagePlanReader {
  /** The plan as it stands: it grows by one slice at each reading call below. */
  readonly plan: PagePlan;
  /** The page's cuts and bound, for the decisions that need them without reading anything (which band an x falls
   *  in, where a column is centred). The plan is their one holder, so they cannot drift from what it read on. */
  readonly cuts: readonly number[];
  readonly bound: number | undefined;
  /** The column zones the page columns declared; empty when the page is read on its cuts alone. */
  readonly zones: readonly DeclaredZone[];
  /** Puts the page's large pictures on the plan and returns the SAME candidates, each wrapped so that the plan
   *  learns whether its pixels came out. Called once per page, before any stage reads them. */
  watchPictures: (candidates: readonly ImageCandidate[]) => ImageCandidate[];
  /** Records each picture with the text the page reads beside it (`asides`). */
  recordAsides: (pairs: readonly AsidePlace[]) => void;
  bands: (items: readonly PdfTextRun[]) => ReadSegment<PdfTextRun>[];
  declared: (items: readonly PdfTextRun[], rankOf: (item: PdfTextRun) => number | undefined) => PdfTextRun[][][];
  /** The whole page read again, in the declared order (see `PageSlice.isWholePage`). */
  declaredWholePage: (
    items: readonly PdfTextRun[],
    rankOf: (item: PdfTextRun) => number | undefined,
  ) => PdfTextRun[][][];
}

/** A drop cap of one segment, and the index of the line it must open — before any line is removed. */
interface CapInColumn {
  readonly cap: PdfTextRun;
  readonly from: number;
  readonly to: number | undefined;
}

/** The seating's own work cap: past this many candidates in one slice, nothing is seated on it. Copied on 11/12/2026
 *  from `lines/pdf-lines.ts#MAX_DROP_CAP_CANDIDATES` (same value); it bounds this module's own loop. */
export const MAX_SEATED_CAP_CANDIDATES = 1_000;

/** Shape is not enough, size decides too: `isDropCap` only tests the shape (one or two letters), because
 *  `liftDropCaps` then rules out on position. Without the size condition the plan lists one-letter words of body
 *  text as drop caps. « Some line of the column is small enough beside it » is « the SMALLEST line is », so the
 *  smallest ink size is taken once per column instead of every line being swept for each candidate. A TURNED run is
 *  never a drop cap, as in `liftDropCaps` (R5 of the review of 14/11, 12/12/2026): the first letter of a vertical banner
 *  would be seated at the head of a body line. */
const isCapOfColumn = (cap: PdfTextRun, line: readonly PdfTextRun[], smallestInk: number): boolean =>
  !cap.isRotated && isDropCap(cap, line) && isCapSizeOver(cap, smallestInk);

/** The smallest size among the inked lines of a column; infinite when none is inked (then nothing is a drop cap). */
const smallestInkOf = (inks: readonly (LineInk | undefined)[]): number => {
  let smallest = Number.POSITIVE_INFINITY;
  for (const ink of inks) if (ink !== undefined && ink.size < smallest) smallest = ink.size;
  return smallest;
};

/**
 * A drop cap already seated opens its own line: it heads its line with the body text. The overhang test cannot say
 * so, because `inkOfLine` takes the line's first inked item, the drop cap itself, and because the cap shares its
 * line's baseline where the overhang asks for a strictly higher one. Naming the next line would move a correct cap.
 *
 * Otherwise the search covers the whole column, not only the lines before as in `liftDropCaps`: when the plan sees
 * these lines the cap was already moved, and it may overlap a line above its target. Lines run top to bottom, so the
 * first that matches is the highest.
 */
const capTarget = (
  cap: PdfTextRun,
  line: readonly PdfTextRun[],
  lineIndex: number,
  inks: readonly (LineInk | undefined)[],
): number | undefined => {
  const isSeated = line.some((run) => run !== cap && run.text.trim() !== "" && isCapSizeOver(cap, run.fontSize));
  if (isSeated) return lineIndex;
  const found = inks.findIndex((ink) => isOverhungBy(cap, ink));
  return found < 0 ? undefined : found;
};

/** The drop caps of ONE segment, decided on the lines as they stand — moving as we go would shift the indices. */
const capsOfColumn = (
  lines: readonly (readonly PdfTextRun[])[],
  inks: readonly (LineInk | undefined)[],
): CapInColumn[] => {
  const found: CapInColumn[] = [];
  const smallestInk = smallestInkOf(inks);
  for (const [lineIndex, line] of lines.entries()) {
    for (const cap of line) {
      if (isCapOfColumn(cap, line, smallestInk))
        found.push({ cap, from: lineIndex, to: capTarget(cap, line, lineIndex, inks) });
    }
  }
  return found;
};

/**
 * 🔴 EACH DROP CAP OPENS THE LINE IT OVERHANGS INSIDE ITS OWN COLUMN — and the plan MOVES it there.
 *
 * It is the rule of `pdf-lines.ts#liftDropCaps`, imported and not copied, applied to a narrower set of lines: that
 * module searches the WHOLE page, before the columns are split, and may give a cap to a line of ANOTHER column that
 * stands a point or two higher. The page-wide line then reads the cap glued to that column's first word, and once the
 * columns are cut the cap stays alone in its own column — a paragraph of one letter. Searching inside the column finds
 * the line a reader sees it open.
 *
 * This runs AFTER the page-wide lift, on lines already grouped, so it costs no new line grouping; regrouping each
 * column's items instead gives the same answer at the price of one grouping per column.
 *
 * A line emptied by a move disappears, exactly as `liftDropCaps` drops it: a paragraph of one letter is what we
 * are removing. The reported `opensLine` is the line's index AFTER that removal.
 *
 * BOUNDED as `liftDropCaps`: each candidate searches every line of its column, so past `MAX_SEATED_CAP_CANDIDATES`
 * candidates in the slice nothing is seated on it — the segments come back as given (copied, empty lines dropped as on
 * the normal path), with no drop cap.
 */
export const seatDropCaps = (
  segments: readonly (readonly PdfTextRun[][])[],
  slice: number,
): { segments: PdfTextRun[][][]; dropCaps: DropCapPlace[] } => {
  if (hasTooManyCandidates(segments))
    return {
      segments: segments.map((lines) => lines.filter((line) => line.length > 0).map((line) => [...line])),
      dropCaps: [],
    };
  const dropCaps: DropCapPlace[] = [];
  const out: PdfTextRun[][][] = [];
  segments.forEach((original, segment) => {
    const lines = original.map((line) => [...line]);
    const caps = capsOfColumn(lines, lines.map(inkOfLine));
    for (const { cap, from, to } of caps) {
      if (to === undefined || to === from) continue;
      lines[from] = lines[from]!.filter((run) => run !== cap);
      lines[to]!.unshift(cap);
    }
    const kept = lines.filter((line) => line.length > 0);
    for (const { cap, to } of caps) {
      dropCaps.push({
        letter: cap.text.trim(),
        x: cap.x,
        y: cap.y,
        fontSize: cap.fontSize,
        slice,
        segment,
        opensLine: to === undefined ? undefined : kept.indexOf(lines[to]!),
      });
    }
    out.push(kept);
  });
  return { segments: out, dropCaps };
};

/** Whether the slice holds more than `MAX_DROP_CAP_CANDIDATES` drop-cap candidates: counted with the test
 *  `capsOfColumn` uses, and stopped one past the bound. */
const hasTooManyCandidates = (segments: readonly (readonly PdfTextRun[][])[]): boolean => {
  let candidates = 0;
  for (const lines of segments) {
    const smallestInk = smallestInkOf(lines.map(inkOfLine));
    for (const line of lines)
      for (const cap of line)
        if (isCapOfColumn(cap, line, smallestInk) && ++candidates > MAX_SEATED_CAP_CANDIDATES) return true;
  }
  return false;
};

/** The vertical extent of a slice, observed on its items; both absent when it carries none. */
const extentOf = (items: readonly PdfTextRun[]): { top: number | undefined; bottom: number | undefined } =>
  items.length === 0
    ? { top: undefined, bottom: undefined }
    : { top: computeMaximum(items, (run) => run.y + run.height), bottom: computeMinimum(items, (run) => run.y) };

/** The extent is measured on inked text, never on filler blanks: a filler item (`str: " "`) runs from the end of one
 *  column to the start of the next and, counted, would make every column look full width. */
const segmentExtent = (lines: readonly (readonly PdfTextRun[])[]): SegmentExtent => {
  const ink = lines.flat().filter((run) => run.text.trim() !== "");
  if (ink.length === 0) return { top: undefined, bottom: undefined, left: undefined, right: undefined };
  return {
    top: computeMaximum(ink, (run) => run.y + run.height),
    bottom: computeMinimum(ink, (run) => run.y),
    left: computeMinimum(ink, (run) => run.x),
    right: computeMaximum(ink, (run) => run.x + run.width),
  };
};

/** A picture's place while the page is read: its readability is learnt when its pixels are read. */
type WatchedPlace = { -readonly [K in keyof PicturePlace]: PicturePlace[K] };

/** The same candidate, whose `read()` also records on `place` whether its pixels came out. */
const watchedCandidate = (candidate: ImageCandidate, place: WatchedPlace): ImageCandidate => ({
  ...candidate,
  read: () => {
    const blocks = candidate.read();
    place.isReadable = blocks !== undefined;
    return blocks;
  },
});

/**
 * 🔴 WHY A RECORDER AND NOT A PRECOMPUTATION.
 *
 * A page is NOT read whole: an image that crosses it cuts it into chunks, and the bands are read per chunk
 * (`pdf-image-anchors.ts#readColumnsWithImages`, `#readPageWithImages`). A page may be read in several chunks, in one, or
 * ask for no geometry at all.
 *
 * Those chunks are not handed out as geometry — `images/pdf-region-order.ts#interleaveRegions` calls its `prose` callback
 * with item lists as it walks the page, several times per band. So a plan built BEFORE the reading would have to run
 * that whole walk a second time, doubling the line grouping and the band readings. The reader therefore asks the plan
 * for each slice, and the plan answers and remembers.
 *
 * NOT recorded: the image that carved a slice. `interleaveRegions` hands its callback items, never the region nor the
 * bounds it cut at. A slice's extent is OBSERVED on its items instead.
 */
export const createPagePlanReader = (cut: ColumnCut | undefined): PagePlanReader => {
  const cuts = cut === undefined ? [] : (cut.all ?? [cut.cut]);
  const bound = cut?.above;
  const zones = cut?.zones;
  /** The page's reading segments: on the declared zones when the page columns gave some, else on the cuts. */
  const bandsOf = (items: readonly PdfTextRun[]): ReadSegment<PdfTextRun>[] =>
    zones !== undefined && zones.length > 0 ? readingZones(items, zones) : readingBands(items, cuts, bound);
  const slices: PageSlice[] = [];
  const pictures: PicturePlace[] = [];
  const dropCaps: DropCapPlace[] = [];
  const asides: AsidePlace[] = [];
  /** The band an x range stands in: `undefined` on a page without cuts, and as soon as a cut falls INSIDE the
   *  range — the same test `pdf-image-anchors.ts#placementOf` uses to call a picture « within » one column. */
  const bandOf = (xMin: number, xMax: number): number | undefined =>
    cuts.length === 0 || cuts.some((cut) => xMin < cut && xMax > cut)
      ? undefined
      : cuts.filter((cut) => cut <= xMin).length;
  /** Seats this slice's drop caps, remembers them, and gives back the segments the reader must publish. */
  const seat = (segments: readonly (readonly PdfTextRun[][])[]): PdfTextRun[][][] => {
    const seated = seatDropCaps(segments, slices.length);
    dropCaps.push(...seated.dropCaps);
    return seated.segments;
  };
  /** Reads a slice in the declared order, seats its drop caps and records it; `isWholePage` marks the whole-page re-read. */
  const inDeclaredOrder = (
    items: readonly PdfTextRun[],
    rankOf: (item: PdfTextRun) => number | undefined,
    isWholePage: boolean,
  ): PdfTextRun[][][] => {
    const read = seat(
      segmentsInDeclaredOrder(
        zones !== undefined && zones.length > 0
          ? bandsOf(items).map((segment) => segment.lines)
          : readingSegments(items, cuts, bound),
        rankOf,
      ),
    );
    slices.push({
      items,
      ...extentOf(items),
      declared: read,
      extents: read.map(segmentExtent),
      ...(isWholePage ? { isWholePage: true } : {}),
    });
    return read;
  };
  return {
    get plan(): PagePlan {
      return { cuts, bound, slices, pictures, dropCaps, asides };
    },
    recordAsides: (pairs) => {
      asides.push(...pairs);
    },
    cuts,
    bound,
    zones: zones ?? [],
    // 🔴 THE PLAN LEARNS READABILITY FROM THE READ ITSELF, by wrapping `read()`. The alternative was to compare the
    // candidates with the anchors `placeImages` kept, and it is worse twice over: it would have to match them by box —
    // two pictures sharing one box become one — and it would have to be called at each of the THREE places that place
    // images, one of which is inside `renderPageTables`, which has no plan. Wrapping is exact and has one call site. A
    // candidate nobody reads stays `isReadable: undefined`, which is the truth about it.
    watchPictures: (candidates) =>
      candidates.map((candidate) => {
        const place: WatchedPlace = {
          top: candidate.top,
          bottom: candidate.bottom,
          xMin: candidate.xMin,
          xMax: candidate.xMax,
          band: bandOf(candidate.xMin, candidate.xMax),
          isReadable: undefined,
        };
        pictures.push(place);
        return watchedCandidate(candidate, place);
      }),
    bands: (items) => {
      const banded = bandsOf(items);
      const seated = seat(banded.map((segment) => segment.lines));
      const read = banded.map((segment, index) => ({ ...segment, lines: seated[index]! }));
      slices.push({ items, ...extentOf(items), bands: read, extents: seated.map(segmentExtent) });
      return read;
    },
    declared: (items, rankOf) => inDeclaredOrder(items, rankOf, false),
    declaredWholePage: (items, rankOf) => inDeclaredOrder(items, rankOf, true),
  };
};

/** The plan of a page read in ONE slice — no image crosses it. */
export const pagePlanOf = (items: readonly PdfTextRun[], cut: ColumnCut | undefined): PagePlan => {
  const reader = createPagePlanReader(cut);
  reader.bands(items);
  return reader.plan;
};
