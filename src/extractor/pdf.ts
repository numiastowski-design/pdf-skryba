/** The one wiring of the PDF path: read the document, decide what holds for the WHOLE document, then send each page down
 *  the stage list and merge the result, with the text source a conservation check reads (runs, deliberate removals).
 *  The layout is one tab per page: nothing is removed or joined between pages (furniture and tables are published as
 *  read). The furniture DETECTION removes nothing from a page: `pdf-document-scale.ts` only keeps the repeated furniture
 *  out of its document-wide measures (heading sizes, column cut, body text area).
 *  Takes a few small document-level decisions itself (the top of each page's text, bold from stroked glyphs, withholding
 *  oversized tables).
 *  NOT here: the ORDER of the page stages and what each one decides (`extractor/pdf-page-stages.ts`), the other decisions
 *  on the geometry — they each have their file, `extractor/pdf-*.ts` — nor the reads of the file
 *  (`extractor/pdf-source.ts`), nor any other reading of the pages with no text (the caller's). */

/**
 * The digital text layer only, read by our own reader (`pdf-source.ts`, `pdf-objects/`). Pure: no I/O beyond the bytes it
 * is given.
 *
 * A page with no extractable text at all (a scanned page, or a fully scanned document) contributes its pictures only
 * (none on a WHOLE scan, whose operators are not named, `pdf-open.ts`; a page without text in a document that has text
 * publishes its images, `pdf-page-stages.ts`) — its index is also reported in `scannedPageIndices`. This extractor never
 * fails on an all-scanned document; `pdf-reading.ts` decides what a scan is and composes the document, and a caller that
 * reads the flagged pages another way replaces them through it, using `pages` (not a pre-flattened `IRDoc`) so a mixed
 * digital/scanned PDF keeps its page order. An empty result on its own is not `EXTRACT_FAILED`: an empty document is an
 * empty page announced, not a failure.
 */

import { foldLayeredHeaders } from "../lib/table-leading-bands";
import type { DocumentNotice, PageLanguage } from "doc-ir";
import type { PdfTableDetection } from "../layout/geometry";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { IRBlock } from "doc-ir";
import { type ReaderLimits } from "doc-ir";
import { MAX_NOTICE_IMAGE_PLACES, MAX_NOTICE_PAGE_RANGES, unpublishedPartNotices } from "doc-ir/internal";
import type { PdfTextUnreadReason, PictureRefusal } from "doc-ir";
import type { LostPlace, PdfLinkSpan } from "./pdf-model";
import { withholdOversizedTables } from "doc-ir/internal";
import { computeGridBand } from "../layout/grid-band";
import { createExtractionCost, count, type ExtractionCost } from "./extraction-cost";
import { openEmbeddedImages, type EmbeddedImageReader } from "./pdf-embedded-images";
import { positionKey } from "../layout/geometry";

import type { PdfExtractResult, PositionedItem, TextSourceRun } from "./pdf-model";
import { openPdfSource, createGlyphReader, readPageSignals } from "./pdf-open";
import { describePdf } from "./pdf-facts";
import { scaleOfPage, decideDocumentScale, type ColumnEvidence, type DocumentScale } from "./pdf-document-scale";
import { createImageStore, type ImageStore } from "./pdf-image-store";
import { createEncodeBudget, type EncodeBudget } from "./pdf-image-window";
import { linesFromItems } from "./pdf-lines";
import { gatherRotatedLines } from "./pdf-rotated-lines";
import { selectHyphenationLanguage, joinCutParagraphs, resolveCutHyphens } from "../layout/cut-word";
import { respaceLetterSpacedRuns } from "./pdf-letter-spacing";
import { buildPageLinkTie } from "./pdf-links";
import type { PdfSource, PdfTextRun } from "./pdf-source";
import type { GlyphFragment } from "./glyph-positions";
import type { BlockImage, PageTableGrid, PdfPageSignals } from "./pdf-table-detector";
import type { MarkBox, VisibleMark } from "./pdf-visible-marks";
import { dropOutsideTrim, findTrimBox, withTrimRemovals } from "./pdf-trim-marks";
import {
  createCentredContainerReader,
  createFirstWordWidthReader,
  valueColumnStarts,
  type ContainerBox,
} from "./pdf-line-breaks";
import { pageMarkers } from "./pdf-page-markers";
import { findPageFigures } from "./pdf-page-figures";
import { createPagePlanReader, type PagePlan } from "./pdf-page-plan";
import type { DeclaredZone } from "./pdf-bands";
import { pageColumnCut, type ColumnCut } from "./pdf-column-cut";
import { drawnBulletCandidates, drawnBulletReader } from "./pdf-drawn-bullets";
import { declaredZones, pageColumnsOf, rowsMeet } from "./pdf-page-columns";
import { declaredRanks } from "./pdf-reading-order";
import { layoutPage, type PageLayout } from "./pdf-page-stages";

/** The PDF path is read from `./pdf`: tests and neighbours already import these
 *  names from it, and each now lives in the file of the stage that decides it. */
export type { ImageAnchor, ImageCandidate, Line, PageRegion, PdfExtractResult, TextRun } from "./pdf-model";
export { isCentredPair, isDeliberateBreak, hangsFromMarker, startsNewItem } from "./pdf-line-breaks";
export { interleaveImages, placeImages, readPageWithImages } from "./pdf-image-anchors";
import { DEFAULT_BAND_LAYOUT, type BandLayout } from "./pdf-image-anchors";
import { DEFAULT_FRAMED_BLOCKS, type FramedBlocks } from "./pdf-framed-blocks";
export { interleaveRegions } from "./pdf-region-order";
export { PAGE_STAGES, layoutPage } from "./pdf-page-stages";

type ImageLoss = { slow: number; unreadable: number; places: readonly LostPlace[] };

/** ONE `pdf-image-unread` notice for the images lost on the pages kept as digital, or none. `replaced`: the pages whose
 *  digital blocks another reading replaced: their images were never to be published, so their losses are not losses. */
export function pdfImageUnreadNotices(
  lossByPage: ReadonlyMap<number, ImageLoss>,
  replaced: ReadonlySet<number>,
): DocumentNotice[] | undefined {
  let slow = 0;
  let unreadable = 0;
  const places: { page: number; id: string; why: PictureRefusal }[] = [];
  for (const [pageIndex, loss] of lossByPage) {
    if (replaced.has(pageIndex)) continue;
    slow += loss.slow;
    unreadable += loss.unreadable;
    for (const place of loss.places) places.push({ page: pageIndex + 1, id: place.id, why: place.why });
  }
  // Page order, always: the map is keyed by page but filled in the order the pages were read, and a notice that moves
  // from one run to the next would be a difference with no cause (determinism).
  places.sort((left, right) => left.page - right.page);
  if (slow + unreadable === 0) return undefined;
  return [
    {
      kind: "pdf-image-unread",
      slow,
      unreadable,
      places: places.slice(0, MAX_NOTICE_IMAGE_PLACES),
      more: Math.max(0, places.length - MAX_NOTICE_IMAGE_PLACES),
    },
  ];
}

/** The closed reasons, in the order their notices are listed: a fixed order, so two runs give the same list. */
const TEXT_UNREAD_REASONS: readonly PdfTextUnreadReason[] = ["limit", "unsupported", "damaged", "unexpected", "font"];

/** Pages (0-based, sorted) folded into 1-based inclusive ranges. */
const pageRangesOf = (sorted: readonly number[]): { from: number; to: number }[] => {
  const ranges: { from: number; to: number }[] = [];
  for (const pageIndex of sorted) {
    const last = ranges.at(-1);
    if (last !== undefined && last.to === pageIndex) last.to = pageIndex + 1;
    else ranges.push({ from: pageIndex + 1, to: pageIndex + 1 });
  }
  return ranges;
};

/** One `pdf-text-unread` notice per reason for the pages whose glyphs could not be built, or none. `replaced`: the pages
 *  another reading replaced — their text is on the page after all, so they are not losses (as `pdfImageUnreadNotices`). */
export function pdfTextUnreadNotices(
  unreadByPage: ReadonlyMap<number, PdfTextUnreadReason>,
  replaced: ReadonlySet<number>,
): DocumentNotice[] | undefined {
  const notices: DocumentNotice[] = [];
  for (const reason of TEXT_UNREAD_REASONS) {
    const pages = [...unreadByPage]
      .filter(([pageIndex, why]) => why === reason && !replaced.has(pageIndex))
      .map(([pageIndex]) => pageIndex);
    if (pages.length === 0) continue;
    const ranges = pageRangesOf([...pages].sort((left, right) => left - right));
    const kept = ranges.slice(0, MAX_NOTICE_PAGE_RANGES);
    const shown = kept.reduce((sum, range) => sum + range.to - range.from + 1, 0);
    notices.push({ kind: "pdf-text-unread", reason, count: pages.length, pages: kept, more: pages.length - shown });
  }
  return notices.length > 0 ? notices : undefined;
}

/** ONE `pdf-part-unread` notice for the XObjects that could not be read, or none: `count` the objects, `pages` their
 *  pages folded into ranges counted from 1, at most `MAX_NOTICE_PAGE_RANGES`, as `pdfTextUnreadNotices`. `replaced`: the
 *  pages another reading replaced lost nothing of their own. */
export function pdfPartUnreadNotices(
  unreadByPage: ReadonlyMap<number, number>,
  replaced: ReadonlySet<number>,
): DocumentNotice[] | undefined {
  const kept = [...unreadByPage].filter(([pageIndex, count]) => count > 0 && !replaced.has(pageIndex));
  if (kept.length === 0) return undefined;
  const pages = kept.map(([pageIndex]) => pageIndex).sort((left, right) => left - right);
  const ranges = pageRangesOf(pages).slice(0, MAX_NOTICE_PAGE_RANGES);
  const shown = ranges.reduce((sum, range) => sum + range.to - range.from + 1, 0);
  const count = kept.reduce((sum, [, objects]) => sum + objects, 0);
  return [{ kind: "pdf-part-unread", count, pages: ranges, more: pages.length - shown }];
}

/** The runs of every page after the two enrichments that need glyphs, and the way back to the reader's own runs. */
interface EnrichedRuns {
  readonly items: PdfTextRun[][];
  /** Leads from a copy (a letter-spaced run, a run carrying link spans) to the original run: the bold keys and the
   *  conservation check both read that one. */
  readonly originalOf: Map<PositionedItem, PdfTextRun>;
}

/** The page's glyphs, each glyph of a linked word copied with its `href`. Called only when some glyph is linked. */
const withLinkedGlyphs = (glyphs: GlyphFragment[], hrefByGlyph: ReadonlyMap<GlyphFragment, string>): GlyphFragment[] =>
  glyphs.map((glyph) => {
    const href = hrefByGlyph.get(glyph);
    return href === undefined ? glyph : { ...glyph, href };
  });

/** The runs, each run a link covers copied with its link spans and led back to the reader's run; the same array when no
 *  run is linked. */
const withLinkSpans = (
  runs: PdfTextRun[],
  spans: ReadonlyMap<PdfTextRun, PdfLinkSpan[]>,
  originalOf: Map<PositionedItem, PdfTextRun>,
): PdfTextRun[] => {
  if (spans.size === 0) return runs;
  return runs.map((run) => {
    const links = spans.get(run);
    if (links === undefined) return run;
    const copy = { ...run, links };
    originalOf.set(copy, originalOf.get(run) ?? run);
    return copy;
  });
};

/**
 * Letter-spaced runs take the glyphs' text before anything reads the runs (`pdf-letter-spacing.ts`). The glyphs are read
 * once per page, by the caller. `originalOf` leads back to the reader's own run: the bold keys and the conservation check
 * both read that one.
 * Then each run a link covers becomes a copy carrying its link spans (`pdf-links.ts`), led back to the reader's run too;
 * and each glyph of a linked word a copy carrying its `href`, which a table cell reads (`pdf-table-render.ts`).
 * `glyphsByPage` is updated in place with the linked glyphs.
 */
const enrichRuns = (
  source: PdfSource,
  readItems: readonly (readonly PdfTextRun[])[],
  glyphsByPage: GlyphFragment[][],
): EnrichedRuns => {
  const originalOf = new Map<PositionedItem, PdfTextRun>();
  const items = readItems.map((runs, pageIndex) => {
    const glyphs = glyphsByPage[pageIndex]!;
    const respaced = respaceLetterSpacedRuns(runs, glyphs, (copy, source) => originalOf.set(copy, source));
    const { spansByRun: spans, hrefByGlyph } = buildPageLinkTie(respaced, glyphs, source.pages[pageIndex]?.links ?? []);
    if (hrefByGlyph.size > 0) glyphsByPage[pageIndex] = withLinkedGlyphs(glyphs, hrefByGlyph);
    const linked = withLinkSpans(respaced, spans, originalOf);
    // A rotated line of several runs is one run, read along its own axis (`pdf-rotated-lines.ts`), led back to its first
    // run.
    return gatherRotatedLines(linked, (copy, source) =>
      originalOf.set(copy, originalOf.get(source) ?? source),
    ) as PdfTextRun[];
  });
  return { items, originalOf };
};

/** What the second reading of the document signals (grids, cuts, bold, boxes...), indexed by page. */
interface DocumentSignals {
  readonly signals: PdfPageSignals;
  readonly gridByPage: Map<number, PageTableGrid>;
  readonly cutByPage: Map<number, PdfPageSignals["columnCuts"][number]>;
  readonly tableDetections: PdfTableDetection[];
  /** The column zones of each page, from what is visible on it (`pdf-page-columns.ts`). */
  readonly zonesByPage: Map<number, DeclaredZone[]>;
  /** The small round fills of each page that may be painted bullets (`pdf-drawn-bullets.ts`), kept when the other
   *  marks are dropped. */
  readonly bulletsByPage: Map<number, VisibleMark[]>;
  /** The finished page each page's crop marks draw, when all four corners say it alike (`pdf-trim-marks.ts`). */
  readonly trimByPage: Map<number, MarkBox>;
}

/** The document's second reading, indexed by page. */
const readSignals = async (bytes: Uint8Array, source: PdfSource, cost: ExtractionCost): Promise<DocumentSignals> => {
  const signals = await readPageSignals(bytes, source, cost);
  const gridByPage = new Map(signals.grids.map((grid) => [grid.pageIndex, grid]));
  const cutByPage = new Map(signals.columnCuts.map((cut) => [cut.pageIndex, cut]));
  const tableDetections: PdfTableDetection[] = signals.grids.map(({ pageIndex, origin }) => ({ pageIndex, origin }));
  const zonesByPage = new Map<number, DeclaredZone[]>();
  const bulletsByPage = new Map<number, VisibleMark[]>();
  const trimByPage = new Map<number, MarkBox>();
  source.pages.forEach((page, pageIndex) => {
    const zones = declaredZones(pageColumnsOf(page, pageIndex, signals).columns, rowsMeet(page));
    if (zones.length > 0) zonesByPage.set(pageIndex, zones);
    const bullets = drawnBulletCandidates(signals.visibleByPage.get(pageIndex) ?? []);
    if (bullets.length > 0) bulletsByPage.set(pageIndex, bullets);
    const trim = findTrimBox(signals.visibleByPage.get(pageIndex) ?? [], { ...page, bottom: page.bottom ?? 0 });
    if (trim !== undefined) trimByPage.set(pageIndex, trim);
  });
  // The marks have served: dropped now, not kept for the whole extraction (the bullet candidates alone stay).
  signals.visibleByPage.clear();
  return { signals, gridByPage, cutByPage, tableDetections, zonesByPage, bulletsByPage, trimByPage };
};

/** The pictures of the document: the large ones of each page, the furniture among them, the store the kept ones go
 *  into, and which pages placed each kept one. */
interface DocumentImages {
  readonly blockImagesAll: BlockImage[][];
  readonly readEmbedded: EmbeddedImageReader | undefined;
  /** The budget of the pictures we encode ourselves, for the whole document (`pdf-image-window.ts#encodeWindow`). */
  readonly encodeBudget: EncodeBudget;
  readonly store: ReturnType<typeof createImageStore>;
  /** The store of one page: what it keeps is also noted in `pagesOfImage`. */
  readonly storeForPage: (pageIndex: number) => ImageStore;
  /** Which pages placed each kept image (by sha256): `composePdfReading` leaves out the images placed only on pages
   *  another reading replaced. The markers we make (`collect`) are not here: a page with no text makes none. */
  readonly pagesOfImage: Map<string, Set<number>>;
}

/** The embedded-image reader, opened once; `undefined` when it refuses the document — the document then comes out
 *  without its large images rather than not at all. */
const openImageReader = async (
  document: PdfObjectsDocument,
  cost: ExtractionCost,
): Promise<EmbeddedImageReader | undefined> => {
  try {
    const reader = await openEmbeddedImages(document);
    count(cost, "pdfLibOpens");
    return reader;
  } catch {
    return undefined;
  }
};

/** The pictures of the document and the store they go into. */
const prepareImages = async (
  document: PdfObjectsDocument,
  readItems: readonly (readonly PdfTextRun[])[],
  signals: PdfPageSignals,
  cost: ExtractionCost,
): Promise<DocumentImages> => {
  // THE LARGE IMAGES. Their reader is opened only if there is one.
  const blockImagesAll = readItems.map((_, pageIndex) => signals.blockImagesByPage.get(pageIndex) ?? []);
  const readEmbedded = blockImagesAll.some((images) => images.length > 0)
    ? await openImageReader(document, cost)
    : undefined;
  const store = createImageStore();
  const pagesOfImage = new Map<string, Set<number>>();
  const storeForPage = (pageIndex: number): ImageStore => ({
    ...store,
    keep: (image) => {
      store.keep(image);
      const pages = pagesOfImage.get(image.sha256);
      if (pages === undefined) pagesOfImage.set(image.sha256, new Set([pageIndex]));
      else pages.add(pageIndex);
    },
  });
  return { blockImagesAll, readEmbedded, store, storeForPage, pagesOfImage, encodeBudget: createEncodeBudget() };
};

/**
 * THE READING ORDER THAT THE DOCUMENT DECLARES, page by page (the logical structure order of a tagged PDF, ISO 32000-1
 * §14.8.2.3). The ranks are set on the reader's own runs, and found again through `originalOf`: a re-spaced run is a COPY,
 * and its copy is not in the table. Nothing here invents a fallback — a page without a usable structure tree has no rank,
 * and its reading stays geometric.
 */
const declaredRankFor = (source: PdfSource, originalOf: ReadonlyMap<PositionedItem, PdfTextRun>) =>
  source.pages.map((page) => {
    const ranks = declaredRanks(page);
    if (ranks === undefined) return undefined;
    const byRun = new Map<PdfTextRun, number>();
    page.runs.forEach((run, index) => {
      const rank = ranks[index];
      if (rank !== undefined) byRun.set(run, rank);
    });
    return (item: PdfTextRun): number | undefined => byRun.get(originalOf.get(item) ?? item);
  });

/** Everything the page loop reads of the document, decided before the first page is laid out. */
interface DocumentRead {
  readonly source: PdfSource;
  readonly cost: ExtractionCost;
  readonly items: PdfTextRun[][];
  readonly glyphsByPage: GlyphFragment[][];
  readonly sourceRun: <R extends PositionedItem>(run: R) => R | PdfTextRun;
  readonly detected: DocumentSignals;
  /** The vertical reach of the detected grids, per page. */
  readonly bandsByPage: ReturnType<typeof computeGridBand>[][];
  readonly scale: DocumentScale;
  readonly images: DocumentImages;
  readonly declaredRankByPage: ReturnType<typeof declaredRankFor>;
  /** The boxed blocks of a column: flat (the default) or one of the two variants in option (`pdf-framed-blocks.ts`). */
  readonly framed: FramedBlocks;
  /** What a band of N ≥ 2 columns becomes: one table of one row × N cells, or one row per rank of numbered
   *  item under the default `item-cells` (`pdf-image-anchors.ts#DEFAULT_BAND_LAYOUT`). */
  readonly bandLayout: BandLayout;
}

/**
 * THE SECOND BOLD SIGNAL: FAKE BOLD, the kind a word processor makes by STROKING the glyph as well as filling it (text
 * rendering mode 2, ISO 32000-1 §9.3.6), when the font family has no weight. The font's name does not say it, nor does
 * the font descriptor.
 *
 * THE EMPHASIS COMES FROM A SECOND READING, matched by position. The two paths return exactly the same coordinates — the
 * property `positionKey` relies on.
 *
 * The matching of fake bold is the same as for named bold, except that it is on the POSITION ALONE: an item carries the
 * text of a whole run, a glyph a single character, so their keys would never coincide if the text were part of them. The
 * first glyph of a run and the run itself share their position exactly.
 */
const boldTestOf = (
  boldKeys: ReadonlySet<string> | undefined,
  glyphs: readonly GlyphFragment[],
  sourceRun: DocumentRead["sourceRun"],
): ((item: PositionedItem) => boolean) => {
  const strokedAt = new Set(
    glyphs.filter((glyph) => glyph.isStroked).map((glyph) => positionKey(glyph.x, glyph.y, "")),
  );
  return (item) =>
    (boldKeys !== undefined && boldKeys.has(positionKey(item.x, item.y, sourceRun(item).text))) ||
    strokedAt.has(positionKey(item.x, item.y, ""));
};

/** The closed rectangles drawn on a page, as the centred-pair rule and the framed blocks read them. */
const boxesOfPage = (signals: PdfPageSignals, pageIndex: number): ContainerBox[] =>
  (signals.boxesByPage.get(pageIndex) ?? []).map((cell) => ({
    left: cell.xLeft,
    right: cell.xRight,
    bottom: cell.yBottom,
    top: cell.yTop,
  }));

/**
 * What the stages ask for, built on the FIRST read and once. A page with no text builds it too, for its pictures alone: a
 * scan's page has no candidate (`pdf-open.ts` names no operator of it), so it opens and counts nothing.
 * `lostImageCounts` receives, per page, how many placed images no reader could obtain (`findPageFigures`).
 */
const pageLayoutReader = (
  doc: DocumentRead,
  pageIndex: number,
  pageItems: readonly PdfTextRun[],
  lostImageCounts: Map<number, () => ImageLoss>,
  /** Where this page's plan is left for whoever asked for it (`onPagePlan`); a page no stage lays out leaves none.
   *  Absent when nobody asked: the plans are then not kept for the whole extraction. */
  pagePlans: Map<number, PagePlan> | undefined,
): (() => PageLayout) => {
  const { source, cost, glyphsByPage, detected, scale, images } = doc;
  const { signals, cutByPage } = detected;
  let laid: PageLayout | undefined;
  return () => {
    if (laid !== undefined) return laid;
    const markers = pageMarkers(images.store, {
      items: pageItems,
      inlineImages: signals.inlineImagesByPage.get(pageIndex) ?? [],
    });
    const { candidates, place, lost } = findPageFigures(images.storeForPage(pageIndex), cost, {
      source: source.pages[pageIndex],
      blockImages: images.blockImagesAll[pageIndex]!,
      readEmbedded: images.readEmbedded,
      encodeBudget: images.encodeBudget,
    });
    lostImageCounts.set(pageIndex, lost);
    // The page columns decide (04/12/2026): their zones when they found some; else only a painted cut bound above a
    // table (`boundedCutAboveGrids`, kept until its witness is seen), never the old statistical gutter.
    const zones = detected.zonesByPage.get(pageIndex);
    const painted = cutByPage.get(pageIndex);
    const cut: ColumnCut | undefined =
      zones !== undefined
        ? {
            cut: zones[0]!.cuts[0]!,
            all: [...new Set(zones.flatMap((zone) => zone.cuts))].sort((a, b) => a - b),
            zones,
          }
        : painted?.above !== undefined
          ? pageColumnCut(pageItems, painted, undefined)
          : undefined;
    const boxes = boxesOfPage(signals, pageIndex);
    const planner = createPagePlanReader(cut);
    pagePlans?.set(pageIndex, planner.plan);
    laid = {
      ...markers,
      wordWidthAt: createFirstWordWidthReader(glyphsByPage[pageIndex]!),
      centredContainer: createCentredContainerReader(
        boxes,
        cut,
        scale.bodyTextArea,
        valueColumnStarts(linesFromItems(pageItems)),
      ),
      imageCandidates: planner.watchPictures(candidates),
      placeDocumentImages: place,
      cut,
      drawnBulletBefore: drawnBulletReader(detected.bulletsByPage.get(pageIndex) ?? []),
      planner,
      frames: boxes,
    };
    return laid;
  };
};

interface LaidOutPages {
  readonly pages: IRBlock[][];
  readonly scannedPageIndices: number[];
  readonly deliberateRemovals: string[];
  /** The same removals, kept by the page whose rendering made them. */
  readonly deliberateRemovalsByPage: string[][];
  readonly lostImageCounts: Map<number, () => ImageLoss>;
  /** 0-based page -> the bands of the tables the table stage rendered on it. */
  readonly tableBandsByPage: Map<number, { top: number; bottom: number }[]>;
  /** The pages carrying at least one one-column region published FLAT, in page order. */
  readonly flattenedGridPages: number[];
  /** 0-based page -> its page plan, for the pages a stage laid out; absent when no caller asked for the plans. */
  readonly pagePlans: Map<number, PagePlan> | undefined;
}

/**
 * THE PLAN LEAVES THIS MODULE ONLY WHEN SOMEONE ASKED FOR IT. A plan holds the page's items, so keeping every plan in the
 * result would retain the whole document's runs after the extraction — a memory cost an ordinary extraction must not pay
 * for a development tool. The plans are not even collected during the extraction when nobody asked.
 */
const reportPagePlans = (
  plans: ReadonlyMap<number, PagePlan> | undefined,
  onPagePlan: ((pageIndex: number, plan: PagePlan) => void) | undefined,
): void => {
  if (onPagePlan === undefined || plans === undefined) return;
  for (const [pageIndex, plan] of [...plans].sort((a, b) => a[0] - b[0])) onPagePlan(pageIndex, plan);
};

/** Each page down the stage list (`pdf-page-stages.ts`), in page order. */
const layoutPages = (doc: DocumentRead, keepPlans: boolean): LaidOutPages => {
  const { items, glyphsByPage, sourceRun, detected, bandsByPage, scale, source, declaredRankByPage } = doc;
  const pages: IRBlock[][] = [];
  const scannedPageIndices: number[] = [];
  const deliberateRemovals: string[] = [];
  const deliberateRemovalsByPage: string[][] = [];
  const lostImageCounts = new Map<number, () => ImageLoss>();
  const tableBandsByPage = new Map<number, { top: number; bottom: number }[]>();
  const flattenedGridPages: number[] = [];
  const pagePlans = keepPlans ? new Map<number, PagePlan>() : undefined;
  for (const [pageIndex, rawItems] of items.entries()) {
    const pageItems = rawItems;
    const keptGlyphs = glyphsByPage[pageIndex]!;
    // The page's own body is never a heading on that page (`scaleOfPage`).
    const { headingLevelOf, isSmallSize } = scaleOfPage(rawItems, scale);
    const outcome = layoutPage({
      pageIndex,
      rawItems,
      items: pageItems,
      framed: doc.framed,
      bandLayout: doc.bandLayout,
      hasText: source.pages[pageIndex]!.hasText,
      glyphs: keptGlyphs,
      isBold: boldTestOf(detected.signals.boldByPage.get(pageIndex), keptGlyphs, sourceRun),
      bands: bandsByPage[pageIndex] ?? [],
      regions: detected.gridByPage.get(pageIndex)?.regions,
      headingLevelOf,
      isSmallSize,
      declaredRank: declaredRankByPage[pageIndex],
      layout: pageLayoutReader(doc, pageIndex, pageItems, lostImageCounts, pagePlans),
    });
    if (outcome.isScanned) scannedPageIndices.push(pageIndex);
    // A PAGE THAT PUBLISHED NO TABLE IS NOT A TABLE-STAGE PAGE for a letters control: it has no band to cut out, so its
    // order is judged on the WHOLE page like any prose page. The table stage can run and publish only flat regions, which
    // is exactly that case: an empty array here would leave the page's order unjudged, where a real move hides.
    if (outcome.tableBands !== undefined && outcome.tableBands.length > 0)
      tableBandsByPage.set(pageIndex, outcome.tableBands);
    // Pages visited in order, one entry at most each: the list stays sorted and without duplicates.
    if (outcome.hasFlattenedGrid === true) flattenedGridPages.push(pageIndex);
    deliberateRemovals.push(...(outcome.deliberateRemovals ?? []));
    deliberateRemovalsByPage.push([...(outcome.deliberateRemovals ?? [])]);
    pages.push(outcome.blocks);
  }
  return {
    pages,
    scannedPageIndices,
    deliberateRemovals,
    deliberateRemovalsByPage,
    lostImageCounts,
    tableBandsByPage,
    flattenedGridPages,
    pagePlans,
  };
};

/** Per page, the images lost by either path (dropped by the detector, or unreadable once placed). */
const imageLossOf = (
  signals: PdfPageSignals,
  lostImageCounts: ReadonlyMap<number, () => ImageLoss>,
): Map<number, ImageLoss> => {
  const imageLossByPage = new Map<number, ImageLoss>();
  for (const pageIndex of new Set([...signals.droppedImagesByPage.keys(), ...lostImageCounts.keys()])) {
    const dropped = signals.droppedImagesByPage.get(pageIndex) ?? { slow: 0, unreadable: 0, places: [] };
    const lost = lostImageCounts.get(pageIndex)?.() ?? { slow: 0, unreadable: 0, places: [] };
    imageLossByPage.set(pageIndex, {
      slow: dropped.slow + lost.slow,
      unreadable: dropped.unreadable + lost.unreadable,
      places: [...dropped.places, ...lost.places],
    });
  }
  return imageLossByPage;
};

/** The tab layout cuts at the page: a header cut into lines folds into ONE row (`lib/table-leading-bands.ts`). */
const withBandsFallen = (pages: readonly (readonly IRBlock[])[]): IRBlock[][] =>
  pages.map((blocks) => foldLayeredHeaders(blocks));

/** The text cycles of every page for a letters control, the structure-tree order of the pages published in it
 *  (`declaredRanks`: the tree accounts for all the page's content text), and the pages the table stage laid out, with
 *  the bands of their rendered tables. A page laid by the table stage keeps its own interleaving: the control judges the
 *  order of its prose outside the bands. */
const letterReference = (
  source: PdfSource,
  tableBandsByPage: ReadonlyMap<number, readonly { top: number; bottom: number }[]>,
): PdfExtractResult["textSource"]["reference"] => {
  const structureOrderByPage = new Map<number, string[]>();
  source.pages.forEach((page, index) => {
    if (page.declaredOrder !== undefined && declaredRanks(page) !== undefined)
      structureOrderByPage.set(index, [...page.declaredOrder]);
  });
  return {
    pages: source.pages.map((page) => page.reference ?? []),
    ...(structureOrderByPage.size > 0 ? { structureOrderByPage } : {}),
    ...(tableBandsByPage.size > 0
      ? {
          tableBandsByPage: new Map(
            [...tableBandsByPage].map(([page, bands]) => [page, bands.map((band) => ({ ...band }))]),
          ),
        }
      : {}),
  };
};

/** A text run reduced to its text and geometry, for the text source. */
const toTextSourceRun = (run: PdfTextRun): TextSourceRun => ({
  text: run.text,
  x: run.x,
  y: run.y,
  width: run.width,
  fontSize: run.fontSize,
  hasEOL: run.hasEOL,
});

/** Per page, why its text is unread. A page whose whole text is unread keeps its reason; one whose glyphs past the bound
 *  were cut says `limit` (a page holds one reason: the cut, which loses more, wins over a font); one that only lost a
 *  font's words says `font` — but not an OCR layer of a scan, whose text is never published (`pdf-page-stages.ts`), so none of
 *  its words is missing. */
const textUnreadReasons = (
  source: PdfSource,
  ocrLayerPageIndices: readonly number[],
): Map<number, PdfTextUnreadReason> => {
  const textUnreadByPage = new Map<number, PdfTextUnreadReason>();
  source.pages.forEach((page, pageIndex) => {
    const reason =
      page.glyphsUnavailableReason ??
      (page.hasCutText === true ? "limit" : undefined) ??
      (page.hasUnreadFont === true && !ocrLayerPageIndices.includes(pageIndex) ? "font" : undefined);
    if (reason !== undefined) textUnreadByPage.set(pageIndex, reason);
  });
  return textUnreadByPage;
};

/** Per page, how many of its XObjects could not be read. */
const unreadObjectCounts = (source: PdfSource): Map<number, number> => {
  const unreadObjectsByPage = new Map<number, number>();
  source.pages.forEach((page, pageIndex) => {
    if (page.unreadObjects !== undefined) unreadObjectsByPage.set(pageIndex, page.unreadObjects);
  });
  return unreadObjectsByPage;
};

/** The pages without the tables wider or longer than the caller's limits, each withheld table's text recorded as a
 *  deliberate removal, and how many were withheld (one notice for the document). */
const withholdTables = (
  pages: readonly IRBlock[][],
  limits: ReaderLimits | undefined,
  deliberateRemovals: string[],
  deliberateRemovalsByPage: readonly string[][],
): { published: IRBlock[][]; tablesWithheld: number } => {
  let tablesWithheld = 0;
  const published = pages.map((page, pageIndex) => {
    const { blocks, withheld } = withholdOversizedTables(
      page,
      (text) => {
        deliberateRemovals.push(text);
        deliberateRemovalsByPage[pageIndex]?.push(text);
      },
      limits,
    );
    tablesWithheld += withheld;
    return blocks;
  });
  return { published, tablesWithheld };
};

/** The result of the extraction: the pages merged and published, the notices, and the text source a conservation check
 *  reads. */
const assembleResult = (
  doc: DocumentRead,
  laid: LaidOutPages,
  readItems: readonly (readonly PdfTextRun[])[],
  limits: ReaderLimits | undefined,
  pageLanguage: PageLanguage,
): PdfExtractResult => {
  const { source, cost, detected, images } = doc;
  const { signals, tableDetections } = detected;
  const { pages, scannedPageIndices, deliberateRemovals } = laid;
  // The pages whose text is INVISIBLE (an OCR layer under a full-page scan): one of them makes the whole PDF a scan
  // (`pdf-reading.ts`). A page that turned out to hold no readable text is a scan first.
  const scannedSet = new Set(scannedPageIndices);
  const ocrLayerPageIndices = signals.ocrLayerPages.filter((pageIndex) => !scannedSet.has(pageIndex));

  const publishedImages = images.store.images();
  const textRuns = readItems.map((pageRuns) => pageRuns.map(toTextSourceRun));
  // Tabs cut a table at the page, as printed: nothing is joined, nothing is dropped between pages.
  // The hyphens of words the paper cut are resolved against the whole document's vocabulary and the hyphenation table of
  // the DOCUMENT's language (`layout/cut-word.ts`). A word cut between two published paragraphs joins them first
  // (`layout/cut-word.ts#joinCutParagraphs`).
  const fallen = withBandsFallen(pages).map((page) => joinCutParagraphs(page));
  const merged = resolveCutHyphens(fallen, selectHyphenationLanguage(fallen, pageLanguage));
  // `deliberateRemovalsByPage` is indexed like `merged`: it relies on no pass above changing the page count (they keep
  // the split by page).
  const deliberateRemovalsByPage = laid.deliberateRemovalsByPage.map((removed) => [...removed]);
  const imageLossByPage = imageLossOf(signals, laid.lostImageCounts);
  const imageNotices = pdfImageUnreadNotices(imageLossByPage, new Set());
  const textUnreadByPage = textUnreadReasons(source, ocrLayerPageIndices);
  const textUnreadNotices = pdfTextUnreadNotices(textUnreadByPage, new Set());
  const unreadObjectsByPage = unreadObjectCounts(source);
  const { published, tablesWithheld } = withholdTables(merged, limits, deliberateRemovals, deliberateRemovalsByPage);
  const notices = [
    ...(imageNotices ?? []),
    ...(textUnreadNotices ?? []),
    ...(pdfPartUnreadNotices(unreadObjectsByPage, new Set()) ?? []),
    ...unpublishedPartNotices({ chartsWithheld: 0, imagesMissing: 0, tablesWithheld }),
  ];
  return {
    pages: published,
    ...(notices.length > 0 ? { notices } : {}),
    imageLossByPage,
    textUnreadByPage,
    unreadObjectsByPage,
    ...(publishedImages.length > 0 ? { images: publishedImages, pagesOfImage: images.pagesOfImage } : {}),
    scannedPageIndices,
    flattenedGridPages: laid.flattenedGridPages,
    // An unread page is no scan: the facts call none of them scanned.
    documentFacts: describePdf(source, {
      scanned: scannedPageIndices.filter((pageIndex) => !textUnreadByPage.has(pageIndex)),
      invisibleText: ocrLayerPageIndices,
    }),
    ...(ocrLayerPageIndices.length > 0 ? { ocrLayerPageIndices } : {}),
    ...(tableDetections.length > 0 ? { tableDetections } : {}),
    cost,
    textSource: {
      runs: textRuns,
      deliberateRemovals,
      deliberateRemovalsByPage,
      reference: letterReference(source, laid.tableBandsByPage),
    },
  };
};

/** The PDF read into one block list per page. `pageLanguage` picks the hyphenation table only when the document's own
 *  language cannot be told (`layout/cut-word.ts#selectHyphenationLanguage`). */
export const extractPdf = async (
  bytes: Uint8Array,
  pageLanguage: PageLanguage = "en",
  opts?: {
    pageLimit?: number;
    firstPages?: number;
    limits?: ReaderLimits | undefined;
    columns?: ColumnEvidence;
    framed?: FramedBlocks;
    bands?: BandLayout;
    /** Development hook: the plan of each page a stage laid out, in page order, once the document is read. */
    onPagePlan?: (pageIndex: number, plan: PagePlan) => void;
  },
): Promise<PdfExtractResult> => {
  // THE WORK COUNTER, created here and returned in the result — never a global state: two concurrent extractions must
  // not add up, and a module-level counter would leak from one document to the next. See `extraction-cost.ts` for what
  // it catches and above all what it does not see.
  const cost = createExtractionCost();
  const { source, items: readItems } = await openPdfSource(
    bytes,
    cost,
    opts?.pageLimit ?? opts?.limits?.pageLimit,
    opts?.firstPages,
  );
  const glyphsOfPage = createGlyphReader(source);
  const glyphsByPage = readItems.map((_, pageIndex) => glyphsOfPage(pageIndex));
  const enriched = enrichRuns(source, readItems, glyphsByPage);
  const { originalOf } = enriched;
  const sourceRun: DocumentRead["sourceRun"] = (run) => originalOf.get(run) ?? run;
  const detected = await readSignals(bytes, source, cost);
  // Text wholly outside the finished page its crop marks draw is dropped before the layout reads it (`pdf-trim-marks.ts`).
  const { items, removedByPage: trimmedByPage } = dropOutsideTrim(enriched.items, detected.trimByPage);

  // THE VERTICAL REACH OF THE DETECTED GRIDS, measured once: the furniture detection uses it never to take a table header
  // for a page footer, the heading detection to exclude the sizes of a table, and the rendering of a page to know what is
  // not prose.
  const bandsByPage = items.map((_, pageIndex) =>
    (detected.gridByPage.get(pageIndex)?.regions ?? []).map((region) => computeGridBand(region.grid)),
  );
  const scale = decideDocumentScale(
    items,
    bandsByPage,
    source.pages.map((page) => page.height),
    source.pages.map((page) => page.bottom ?? 0),
    { fillsByPage: detected.signals.filledByPage, evidence: opts?.columns ?? "gutter" },
  );
  const images = await prepareImages(source.document, readItems, detected.signals, cost);
  const declaredRankByPage = declaredRankFor(source, originalOf);

  const doc: DocumentRead = {
    source,
    cost,
    items,
    glyphsByPage,
    sourceRun,
    detected,
    bandsByPage,
    scale,
    images,
    declaredRankByPage,
    framed: opts?.framed ?? DEFAULT_FRAMED_BLOCKS,
    bandLayout: opts?.bands ?? DEFAULT_BAND_LAYOUT,
  };
  const laidOut = layoutPages(doc, opts?.onPagePlan !== undefined);
  const laid: LaidOutPages = withTrimRemovals(laidOut, trimmedByPage);
  reportPagePlans(laid.pagePlans, opts?.onPagePlan);
  return assembleResult(doc, laid, readItems, opts?.limits, pageLanguage);
};
