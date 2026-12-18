/** The ordered list of stages a PDF page goes through, and the three stages themselves: the first one that claims the page
 *  decides it.
 *  NOT here: what holds for the WHOLE document — furniture, heading scale, gutter, signals (`extractor/pdf.ts`,
 *  `extractor/pdf-document-scale.ts`) — nor any geometry decision, which each have their own file (`extractor/pdf-*.ts`,
 *  `layout/*.ts`). */

/**
 * THE PDF PIPELINE, WRITTEN DOWN. The order the stages run in is a LIST here, and the rule it obeys is one sentence:
 *
 *   **the first stage that claims the page decides it, and the last one never abstains.**
 *
 * A stage answers what it sees (`PageOutcome`) or abstains (`undefined`) — the same answer shape the single-answer
 * detectors of `layout/` give. Adding a rule later is adding a stage to `PAGE_STAGES`, at the position where it should
 * get its say; it is never a new branch inside another stage.
 *
 * ⚠️ THE ORDER IS THE BEHAVIOUR, not a presentation choice. Two pairs cannot be swapped:
 *  - `scannedPage` before everything: a page with no readable text has no geometry to lay out; it only reads its pictures
 *    (none on a scan: its operators are never named);
 *  - `tablePage` before `flowingPage`: the flowing stage is the FALLBACK a refused table lands on (flat text, never a
 *    silent loss), so it can only run once the table stage has given up.
 *
 * TWO ACCUMULATORS CROSS THE STAGES, and they are passed explicitly rather than reached for: the cost counter and the
 * image store, both built per extraction in `pdf.ts` and both reachable only through `PageContext`. A stage otherwise
 * reads its context and returns its answer.
 */

import type { IRBlock } from "doc-ir";
import type { MergeMap, TableGrid } from "../layout";
import type { HeadingLevelReader } from "../headings";
import type { GlyphFragment } from "./glyph-positions";
import type { ColumnCut } from "../columns";
import type { GridBand } from "./pdf-document-scale";
import type { FramedBlocks } from "../page-plan";
import { cutsLeaveGrid, gridPageBlocks, type GridRule } from "../grid-page";
import { readPageWithImages, type BandLayout } from "../page-plan";
import { placeImages } from "../images";
import type { DrawnBulletLine } from "../lists";
import type { ImageCandidate, Line, PositionedItem } from "../model";
import type { FrameBox, PagePlanReader } from "../page-plan";
import { aboveFoot, footOnGrid, withoutNumberBesideBlock } from "./pdf-page-foot";
import { renderPageTables } from "./pdf-page-tables";
import { withoutFigureGrids } from "../figures";
import type { PageMarkers } from "./pdf-page-markers";
import {
  asidePictureReader,
  createAlignmentContainerReader,
  paragraphsFromSegment,
  withoutAlignmentInTablesAndLists,
} from "../paragraphs";
import type { PdfTextRun } from "./pdf-source";

/** What the table and flowing stages need and the scanned stage reads only in part: the markers, the figures and the
 *  column cut of one page. Built on first use — see `PageContext.layout`. */
export interface PageLayout extends PageMarkers {
  /** Exact width of the first word at an ordinate — abstains with 0. */
  wordWidthAt: (y: number, left?: number, unit?: "group") => number;
  /** The width of the container two lines share, for the centred-pair rule
   *  (`paragraphs/pdf-line-breaks.ts#createCentredContainerReader`). */
  centredContainer: (line: Line, next: Line, segment: readonly Line[]) => number | undefined;
  /** The document's body text area (`paragraphs/body-text-area.ts`): with the page's cuts, the container a block's
   *  alignment is measured in (`paragraphs/alignment-container.ts`). Absent when the document has none. */
  bodyTextArea: { left: number; right: number } | undefined;
  /** The page's large images, not read yet. */
  imageCandidates: readonly ImageCandidate[];
  /** Keeps for publication the images of the blocks that were KEPT. */
  placeDocumentImages: (blocks: readonly IRBlock[]) => void;
  /** Where this page's columns are cut, if anywhere. */
  cut: ColumnCut | undefined;
  /** A painted bullet stands before the line (`lists/pdf-drawn-bullets.ts`). */
  drawnBulletBefore: (line: DrawnBulletLine) => boolean;
  /** 🔴 THE PAGE'S PLAN, built once here and asked for every reading of this page
   *  (`page-plan/pdf-page-plan.ts`): it holds the cuts above, and records the slices the page is read in. */
  planner: PagePlanReader;
  /** The closed rectangles drawn on the page (`tables/detect/pdf-table-detector.ts#boxesByPage`): the candidate frames of the boxed
   *  blocks of a column (`page-plan/pdf-framed-blocks.ts`), each with what is drawn on it: the drawn frames of the flow
   *  (`page-plan/pdf-drawn-frames.ts`). */
  frames: readonly FrameBox[];
  /** The thin horizontal rules drawn on the page (`grid-page/pdf-grid-rules.ts`): what the grid's table families read. */
  rules: readonly GridRule[];
  /** Is this token written whole somewhere in the document (`tables/render/document-words.ts#documentWordsOf`)? For the words a
   *  table cell cut without a hyphen. Absent, no such word is joined. */
  isDocumentWord?: (token: string) => boolean;
}

/** What every stage reads. Built once per page by `pdf.ts`. */
export interface PageContext {
  pageIndex: number;
  /** The items as the reader gives them, running headers and footers INCLUDED. */
  rawItems: readonly PdfTextRun[];
  /** ⚠️ THE SAME ITEMS AS `rawItems`, furniture INCLUDED — what a stage lays out. A running header or footer IS
   *  published; the furniture detection only keeps it out of the document-wide MEASURES (heading sizes, column cut, body
   *  text area), see `pdf-document-scale.ts`. The two fields are kept apart so that a stage that one day needs the
   *  furniture-free view can ask for it without changing every caller. */
  items: readonly PdfTextRun[];
  /**
   * Whether the page carries readable text, computed once by `readPdfSource` on the raw runs. Respacing and link marking
   * change neither a run's non-blank characters nor the line-grouping geometry, so it equals
   * `extractor/readable-text.ts#hasReadableRuns(rawItems)`.
   */
  hasText: boolean;
  glyphs: readonly GlyphFragment[];
  isBold: (item: PositionedItem) => boolean;
  /** The vertical reach of the grids DETECTED on this page — rendered or not. */
  bands: readonly GridBand[];
  /** How the boxed blocks of a column come out, as the caller asked; absent, the page plan's default. */
  framed: FramedBlocks | undefined;
  /** What a band of N ≥ 2 columns becomes, as the caller asked; absent, the page plan's default. */
  bandLayout: BandLayout | undefined;
  /** The tabular regions detected on this page, if any. */
  regions: readonly { grid: TableGrid; merge?: MergeMap }[] | undefined;
  /** The heading level of a size, decided for this PAGE on its own sizes (`headings/page-scale.ts#scaleOfPage`). */
  headingLevelOf: HeadingLevelReader;
  /** Smaller than the page's body: the paragraph is « Small text ». */
  isSmallSize: (size: number) => boolean;
  /** The rank the DOCUMENT ITSELF gives a text cycle in its reading order,
   *  when this page is tagged and its tree accounts for all of its text
   *  (`reading/pdf-reading-order.ts`). Absent on every other page — which is most of
   *  them — and the order is then purely geometric. Only `flowingPage` reads
   *  it: a page the table stage claims keeps `renderPageTables`'s own region
   *  interleaving. */
  declaredRank?: ((item: PdfTextRun) => number | undefined) | undefined;
  /** ⚠️ MEMOISED BY THE CALLER, and that is not an optimisation: building it
   *  twice would open the page's images twice and count them twice. */
  layout: () => PageLayout;
  /** The running foot read on its own (`./pdf-page-foot.ts#footOnGrid`): its runs stay in `items` and in the margins they
   *  measure, and out of the blocks. Absent, the foot is read with the page. */
  foot?: ReadonlySet<PdfTextRun>;
}

/** What a stage saw. The two flags are the page's SIDE outputs — the caller
 *  collects them into the result's index lists. */
export interface PageOutcome {
  blocks: IRBlock[];
  /** Nothing readable was extracted: the caller may read this page another way. */
  isScanned?: boolean;
  /** The texts this page's rendered tables removed ON PURPOSE (collapsed
   *  paintings of one mark), and the markers its lists removed that are a
   *  letter (an « o » item), for the text-conservation check. In memory only:
   *  it is the document's own text. */
  deliberateRemovals?: string[];
  /** Set by `tablePage` ONLY, when it answers: the top/bottom (y up) of the tables it RENDERED, the bands its
   *  interleaving consumes. The page's prose follows the geometry, so a letters control judges the order of the prose
   *  outside these bands only. Its presence marks a page laid out by the table stage. */
  tableBands?: { top: number; bottom: number }[];
  /** Set by `tablePage` ONLY, when at least one one-column region of the page was published FLAT
   *  (`tables/render/pdf-table-render.ts#flatOneColumnRegion`): the caller lists the page in `PdfExtractResult.flattenedGridPages`. */
  hasFlattenedGrid?: boolean;
}

/** A stage answers what it sees on the page, or abstains and lets the next
 *  one look. */
interface PageStage {
  name: string;
  run: (page: PageContext) => PageOutcome | undefined;
}

/** Items of a page read on its 5 mm grid (`grid-page/pdf-grid-page.ts`), or nothing when none stand side by side: the
 *  whole page (`gridPage`), or its running foot (`withFootApart`). */
const gridBlocks = (
  page: PageContext,
  laid: PageLayout,
  items: readonly PdfTextRun[],
  recordRemoval: (text: string) => void,
): IRBlock[] | undefined =>
  gridPageBlocks(
    items,
    (segment, right) =>
      proseOnGrid(page, laid, segment, { container: alignmentContainerOf(laid), right, recordRemoval }),
    laid.rules,
  );

/** The paragraphs of a segment read on the grid, against `containerRight`. */
const proseOnGrid = (
  page: PageContext,
  laid: PageLayout,
  segment: PdfTextRun[][],
  reading: {
    container: ReturnType<typeof createAlignmentContainerReader>;
    right: number | undefined;
    recordRemoval: (text: string) => void;
  },
): IRBlock[] =>
  paragraphsFromSegment(segment, {
    containerRight: reading.right,
    isBold: page.isBold,
    wordWidthAt: laid.wordWidthAt,
    markerBefore: laid.markerBefore,
    headingLevelOf: page.headingLevelOf,
    isSmallSize: page.isSmallSize,
    centredContainer: laid.centredContainer,
    alignmentContainer: reading.container,
    bodyTextRight: laid.bodyTextArea?.right,
    drawnBulletBefore: laid.drawnBulletBefore,
    movesSideBlocks: false,
    recordRemoval: reading.recordRemoval,
  });

/** The paragraphs of the page's foot: it runs under every column, so the page's cuts do not bound its alignment. */
const footProse = (
  page: PageContext,
  laid: PageLayout,
  segment: PdfTextRun[][],
  recordRemoval: (text: string) => void,
  right?: number,
): IRBlock[] =>
  proseOnGrid(page, laid, segment, {
    container: createAlignmentContainerReader([], undefined, laid.bodyTextArea),
    right,
    recordRemoval,
  });

/** A stage that reads the page without its running foot when the foot stands in pieces side by side: the grid reads the
 *  foot, under the rest (`./pdf-page-foot.ts`). */
const withFootApart =
  (run: PageStage["run"]): PageStage["run"] =>
  (page) => {
    const laid = page.layout();
    const deliberateRemovals: string[] = [];
    const recordRemoval = (text: string): void => void deliberateRemovals.push(text);
    const foot = footOnGrid(page.items, [...page.bands, ...laid.imageCandidates, ...laid.frames], (items) =>
      gridPageBlocks(items, (segment, right) => footProse(page, laid, segment, recordRemoval, right), laid.rules),
    );
    if (foot === undefined) return run(page);
    const outcome = run({ ...page, foot: foot.runs });
    return (
      outcome && {
        ...outcome,
        blocks: [...outcome.blocks, ...withoutAlignmentInTablesAndLists(foot.blocks)],
        deliberateRemovals: [...(outcome.deliberateRemovals ?? []), ...deliberateRemovals],
      }
    );
  };

/** A page with no extractable text at all. Its index is reported, so the caller can read it another way. Its PICTURES are
 *  published (a cover or a diagram in a document with text is no scan and is published as it is): the same figures as on
 *  a page with text, in reading order, with no prose between them. On a scan the page has no candidate at all (its
 *  operators are not named, `pdf-open.ts`), so this stays free. */
const scannedPage: PageStage = {
  name: "scanned-page",
  run: (page) => {
    if (page.hasText) return undefined;
    const laid = page.layout();
    const imageAnchors = placeImages(laid.imageCandidates);
    laid.placeDocumentImages(imageAnchors.flatMap((anchor) => anchor.blocks));
    return {
      blocks: readPageWithImages([], imageAnchors, laid.planner, { layout: "flow" }, () => []),
      isScanned: true,
    };
  },
};

// NO STAGE FOR AN INVISIBLE OCR LAYER, AND NO PUBLICATION OF IT EITHER. A page whose text is hidden under a full-page scan
// has no stage of its own here, and its hidden text is no fallback: one such page makes the WHOLE PDF a scan (`pdf.ts`
// `ocrLayerPageIndices`, `pdf-reading.ts`), and a scanner's own OCR layer is often wrong. A page with no text at all is a
// scan too (`scannedPage`).

/** A BOUNDED cut only: a page with a grid is read on the cut that holds ABOVE that grid, never on an unbounded one. */
const boundedCutOf = (cut: ColumnCut | undefined): { cut: number; above: number } | undefined =>
  cut?.above === undefined ? undefined : { cut: cut.cut, above: cut.above };

/**
 * A page carrying one or more grids, laid out in full — its tables, the prose
 * between them, and the images that fall outside them.
 *
 * ⚠️ IT ABSTAINS TWICE, and the second one matters: no region at all, and a
 * region whose conservation invariant does not hold (`renderPageTables`
 * returns nothing). Both land on `flowingPage`, which is the written fallback
 * — flat text, never a silent one.
 */
const tablePage: PageStage = {
  name: "table-page",
  run: (page) => ((page.regions ?? []).length === 0 ? undefined : withFootApart(renderedTables)(page)),
};
const renderedTables: PageStage["run"] = (page) => {
  // A grid whose every word a figure draws is that figure's own lines: its words are in the figure's picture.
  const regions = withoutFigureGrids(page.regions, page.rawItems, page.items);
  if (regions === undefined || regions.length === 0) return undefined;
  // `bands` holds one band per detected region, in their order: the regions left out take theirs with them.
  const bands =
    regions === page.regions ? page.bands : page.bands.filter((_, i) => regions.includes(page.regions![i]!));
  const laid = page.layout();
  const boundedCut = boundedCutOf(laid.cut);
  const deliberateRemovals: string[] = [];
  const recordRemoval = (text: string): void => void deliberateRemovals.push(text);
  let tableBands: { top: number; bottom: number }[] = [];
  let flattenedGrid = false;
  const rendered = renderPageTables(
    page.items,
    regions,
    page.glyphs,
    page.isBold,
    laid.wordWidthAt,
    boundedCut,
    laid.markerBefore,
    page.headingLevelOf,
    laid.imageCandidates,
    laid.centredContainer,
    recordRemoval,
    bands,
    (bands) => {
      tableBands = bands;
    },
    page.declaredRank,
    () => {
      flattenedGrid = true;
    },
    laid.isDocumentWord,
    laid.bodyTextArea?.right,
    page.foot,
    // A cell's line opens an item on a painted bullet too (`tables/render/cell-list-leads.ts`, 17/12/2026).
    { ...laid.cellMarkers, drawnBulletBefore: laid.drawnBulletBefore },
    // A column zone holding a picture is read as on a page without a table (`./pdf-picture-zones.ts`).
    laid.cut?.zones === undefined
      ? undefined
      : {
          zones: laid.cut.zones,
          read: (items, anchors, zone) => {
            const toBlocks = flowingBlocks(page, laid, recordRemoval);
            // A zone of blocks side by side keeps one paragraph per line in its cells (`rows/families/side-by-side-blocks.ts`).
            const cellBlocks: typeof toBlocks =
              zone.blocks === true
                ? (segment, reading) => toBlocks(segment, { ...reading, keepsLines: true })
                : toBlocks;
            return withoutAlignmentInTablesAndLists(
              readPageWithImages(items, anchors, laid.planner, bandReading(page, laid), cellBlocks),
            );
          },
        },
  );
  if (!rendered) return undefined;
  laid.placeDocumentImages(rendered);
  return {
    // A picture in a table cell keeps no alignment (`paragraphs/alignment-scope.ts`); its prose measured none.
    blocks: withoutAlignmentInTablesAndLists(rendered),
    tableBands,
    ...(flattenedGrid ? { hasFlattenedGrid: true } : {}),
    ...(deliberateRemovals.length > 0 ? { deliberateRemovals } : {}),
  };
};

/** The container a block's alignment is measured in on this page: its column between the page's cuts, else the body
 *  text area (`paragraphs/alignment-container.ts`). The table stage does not ask: its prose and cells keep no alignment. */
const alignmentContainerOf = (laid: PageLayout): ReturnType<typeof createAlignmentContainerReader> =>
  createAlignmentContainerReader(laid.planner.cuts, laid.planner.bound, laid.bodyTextArea);

/** How the bands of a page read with its pictures come out, as the caller asked. */
const bandReading = (page: PageContext, laid: PageLayout): Parameters<typeof readPageWithImages>[3] => ({
  layout: page.bandLayout,
  framed: page.framed,
  frames: laid.frames,
});

/** The paragraphs of a segment of a page read with its pictures (`flowingPage`, and a picture's zone on a table page). */
const flowingBlocks =
  (
    page: PageContext,
    laid: PageLayout,
    recordRemoval: (text: string) => void,
  ): Parameters<typeof readPageWithImages>[4] =>
  (segment, reading) => {
    const { lines, containerRight } = aboveFoot(segment, page.foot);
    return paragraphsFromSegment(lines, {
      containerRight,
      isBold: page.isBold,
      wordWidthAt: laid.wordWidthAt,
      markerBefore: laid.markerBefore,
      headingLevelOf: page.headingLevelOf,
      isSmallSize: page.isSmallSize,
      centredContainer: laid.centredContainer,
      alignmentContainer: alignmentContainerOf(laid),
      bodyTextRight: laid.bodyTextArea?.right,
      asidePicture: asidePictureReader(laid.imageCandidates),
      drawnBulletBefore: laid.drawnBulletBefore,
      // A page with column cuts is read in columns: no small block moves below its neighbours there.
      movesSideBlocks: (reading?.movesSideBlocks ?? true) && laid.planner.cuts.length === 0,
      keepsLines: reading?.keepsLines,
      recordRemoval,
    });
  };

/**
 * THE STAGE THAT CLOSES THE LIST: whatever no stage above claimed is read as flowing text — images first, then the band
 * reading inside each vertical chunk, then paragraphs inside each band.
 *
 * A PAGE CAN BE A TABLE *AND* TWO BANDS. An UNBOUNDED cut only ever comes out for pages no table stage kept; a BOUNDED one
 * (`above`) also comes out for a page with a grid, and holds only above that grid. With no cut, `readingSegments` returns
 * a single segment.
 *
 * Every anchor is kept here: there is no rendered table for an image to fall into.
 */
const flowingPage: PageStage = {
  name: "flowing-page",
  run: withFootApart((page) => {
    const laid = page.layout();
    const imageAnchors = placeImages(laid.imageCandidates);
    laid.placeDocumentImages(imageAnchors.flatMap((anchor) => anchor.blocks));
    const deliberateRemovals: string[] = [];
    return {
      deliberateRemovals,
      // A table the plan made of the page's prose, and a list, keep no alignment (`paragraphs/alignment-scope.ts`).
      blocks: withoutAlignmentInTablesAndLists(
        readPageWithImages(
          page.items,
          imageAnchors,
          // The plan carries every cut of the document, not the dominant one alone: a four-column page has three.
          laid.planner,
          bandReading(page, laid),
          flowingBlocks(page, laid, (text) => deliberateRemovals.push(text)),
          page.declaredRank,
        ),
      ),
    };
  }),
};

/**
 * A TRIAL of 09/12/2026 (branch `essai-quadrillage-app`): a page read on its 5 mm grid (`grid-page/pdf-grid-page.ts`), where two
 * pieces of a line an empty square apart stand side by side. It abstains on what the flowing stage alone knows how to
 * read — a page with column cuts (save a column of labels, `grid-page/pdf-grid-page.ts#cutsLeaveGrid`), pictures or boxed
 * blocks — and on a page where no line holds two
 * pieces, which the flowing stage reads as before. A TAGGED page goes this way too: its order is then the geometry's,
 * top to bottom, not the one its tags declare (a Word CV declares its left column before its right one).
 */
const gridPage: PageStage = {
  name: "grid-page",
  run: (page) => {
    const laid = page.layout();
    if (
      !cutsLeaveGrid(laid.planner.cuts, page.items, laid.rules) ||
      laid.imageCandidates.length > 0 ||
      laid.frames.length > 0
    )
      return undefined;
    const deliberateRemovals: string[] = [];
    const blocks = gridBlocks(page, laid, page.items, (text) => deliberateRemovals.push(text));
    return blocks === undefined ? undefined : { blocks: withoutAlignmentInTablesAndLists(blocks), deliberateRemovals };
  },
};

/** THE ORDER, and it is what this file exists for. Adding a rule later is
 *  adding a stage here, at the place where it should get its say. */
export const PAGE_STAGES: readonly PageStage[] = [scannedPage, tablePage, gridPage, flowingPage];

/**
 * Runs a page down the list (`runStages`) and returns the first answer.
 *
 * The trailing call is NOT a second run of `flowingPage`: as long as it
 * closes `PAGE_STAGES` the loop returns before reaching it. It is there so
 * that taking it out of the list still lays the page out, instead of dropping
 * its content without a sound.
 */
export const layoutPage = (page: PageContext): PageOutcome => {
  // A page number set beside the last block of the page is read after it, whichever stage lays the page out.
  const apart = withoutNumberBesideBlock(page.items, page.pageIndex + 1);
  if (apart === undefined) return runStages(page);
  const outcome = runStages({ ...page, items: apart.items });
  const deliberateRemovals = [...(outcome.deliberateRemovals ?? [])];
  const number = footProse(page, page.layout(), [[apart.number]], (text) => deliberateRemovals.push(text));
  return { ...outcome, blocks: [...outcome.blocks, ...number], deliberateRemovals };
};

const runStages = (page: PageContext): PageOutcome => {
  for (const stage of PAGE_STAGES) {
    const outcome = stage.run(page);
    if (outcome !== undefined) return outcome;
  }
  return flowingPage.run(page) ?? { blocks: [] };
};
