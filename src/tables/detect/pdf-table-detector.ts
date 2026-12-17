/** The cascade of table detection over a document: per page, the text runs become fragments and visual lines, the page
 *  walk (`./page-walk.ts`) gives its segments, fills and images, and the stages turn them into page grids — vector grid
 *  first, aligned text as the fallback, then the boxes-in-voids rule and the second opinion on a grid
 *  (`gridHoldsItsContent`). Also gathers the page signals other stages read: the bounded column cut above the grids
 *  (`boundedCutAboveGrids`, the columns' cut handed in), bold positions, closed boxes, visible marks under their
 *  document budget; and hands the page's pictures to the images' verdicts (`images/pdf-page-images.ts`: OCR layer,
 *  marker or block), which keep their own thresholds.
 *  NOT here: the walk over the operators (`./page-walk.ts`), the tolerances and what counts as a grid
 *  (`layout/geometry.ts`), how a grid becomes a table block (`tables/render/pdf-table-render.ts`).
 *
 *  THIS IS THE COUPLED SIDE OF THE BOUNDARY, and it is deliberate: the pure geometry never sees an operator, only
 *  segments and fragments, so it stays testable without a PDF. The detection itself writes no page; the bounded column cut it
 *  computes, and the inline-image PNGs the images encode during its pass, are published by the stages that read its
 *  signals.
 *
 *  The prose-column verdict is NOT decided here: the columns hand in their reading of a page's lines
 *  (`./page-signal-rules.ts#ProseColumnReading`, wired in `extractor/pdf-open.ts`), so the table module never imports
 *  the column module and never holds its rules. */

import { computeMaximum } from "../../util";
import { type ExtractionCost } from "../../extractor/extraction-cost";
import { toFragment, type LostPlace } from "../../model";
import type { PdfTableOrigin } from "doc-ir";
import {
  createImageSignals,
  isOcrLayerPage,
  sortBarePageImages,
  sortTextPageImages,
  type BlockImage,
  type InlineImage,
} from "../../images";
import type { PdfSource } from "../../extractor/pdf-source";
import {
  classifyLineSegment,
  positionKey,
  type CellRect,
  type ClassifiedLine,
  type Fragment,
  type MergeMap,
  type TableGrid,
} from "doc-ir/internal";
import { findDominantTextSize } from "../../layout";
import { SIZE_STEP_PT } from "../rules";
import {
  buildGridFromAlignedRows,
  detectAlignedColumns,
  hasWeakTabularitySignal,
  identifyAlignedTableLines,
} from "./aligned-grid";
import { assignFragmentsToCells, groupFragmentsIntoVisualLines } from "./fragment-cells";
import { findCellsByIntersection, isBoxesInVoidsRegion } from "./intersection-cells";
import { detectMergedCells } from "./merged-cells";
import { withoutUnderlines } from "./underlines";
import { buildGridsFromVectorLines, removeImageFrames } from "./vector-grid";
import { splitSideBySideGrids } from "./side-by-side-grids";
import { withFrameContents } from "./frame-contents";
import { ruledFieldsMerge } from "../refine/ruled-fields";
import { fragmentsInRowExtent, refineGrids } from "../refine/grid-refinements";
import { createDocumentMarkBudget, keepsPageMarks, type VisibleMark } from "../../extractor/pdf-visible-marks";
import type { PageSignalRules } from "./page-signal-rules";
import { walkPage } from "./page-walk";
import { refusingAlignedFamily } from "../families";
import { rowRulingOf, type RowRuling } from "./row-ruling";
import { ruledRowGrids, unmergedCells, withRuledRows } from "./ruled-rows";
import { headerFactsOf, type HeaderFacts } from "./header-row";
import type { PanelBox } from "./card-panels";

/** The table candidate of one page. */
export interface PageTableGrid {
  pageIndex: number;
  origin: PdfTableOrigin;
  /** The FIRST region of the page, present only when a usable grid was built. Rendering goes through `regions` — a page
   *  can carry several. Callers still check that the content fits the grid (`assignFragmentsToCells`) before rendering:
   *  a grid here means "one was constructed", not "it is proven clean". */
  grid?: TableGrid;
  /** ALL the tabular regions of the page, in the order the vote finds them. Absent for alignment grids, which only
   *  produce one. */
  regions?: readonly {
    grid: TableGrid;
    merge?: MergeMap;
    ruling?: RowRuling;
    header?: HeaderFacts;
    /** A grid of stat cards (`./card-grids.ts`): its panels, row by row from the top, each from the left. */
    cards?: readonly (readonly PanelBox[])[];
  }[];
  /** The merge map, when a vector grid was read — a merged cell leaves a HOLE in the separators, and this is the only
   *  place where that hole is still visible (`layout/merged-cells`). Absent for alignment grids: with no border, there is
   *  no separator whose absence would mean anything. */
  merge?: MergeMap;
  /** `vector-borders`: absent — the grid's own row and column bounds already delimit the table.
   *  `alignment-no-borders`: which lines (indices into the caller's OWN `fragmentsByLine`, built from the SAME runs) are
   *  the table, against the surrounding prose. */
  lineRange?: { startLine: number; endLine: number };
}

/** What the detector reads off every page, beside the table candidates. */
export interface PdfPageSignals {
  /** The table candidates. */
  grids: PageTableGrid[];
  /**
   * Pages where an INVISIBLE text layer covers a full-page scan. Deliberately NOT a field of `PageTableGrid`: a scan page
   * is not a table candidate, and most of the pages concerned have no entry in `grids` (ordinary prose pushes nothing),
   * so the signal would be lost for the pages that need it most.
   */
  ocrLayerPages: number[];
  /** Pages whose text reads in bands, with the x coordinate where to cut, and the bound above which the cut holds when
   *  it is the edge of a painted cell. Separate from `grids`: it is not a table candidate. */
  columnCuts: { pageIndex: number; cut: number; above?: number }[];
  /** Per page, the positions of the runs drawn in BOLD — `positionKey` keys. Absent for a page without any bold, rather
   *  than an empty set. */
  boldByPage: Map<number, Set<string>>;
  /** The images the SIZE OF A CHARACTER, already encoded as PNG, with their footprint: the markers placed within a text
   *  line. Large images are NOT here — see `images/pdf-page-images.ts`. */
  inlineImagesByPage: Map<number, InlineImage[]>;
  /** The images taller than the images' ratio of body sizes (`images/pdf-page-images.ts`), per page: footprint and object number, not yet
   *  read. Absent for a page without any. */
  blockImagesByPage: Map<number, BlockImage[]>;
  /** Per page, the large images the detector left out because our reader gave no reference for them, counted by
   *  cause (`PdfSourcePage.findImageFailure`). Added to what `findPageFigures` loses at reading time (`extractPdf`). */
  droppedImagesByPage: Map<number, { slow: number; unreadable: number; places: LostPlace[] }>;
  /** Every closed rectangle drawn on a page (`findCellsByIntersection` over all its strokes). Absent for a page without
   *  any. */
  boxesByPage: Map<number, CellRect[]>;
  /** What the eye sees painted on each page with text (`walkPage(...).visible`), for the page columns
   *  (`columns/pdf-page-columns.ts`). Filled only when asked (`keepMarks`): production keeps nothing it does not read.
   *  Absent for a page without any. */
  visibleByPage: Map<number, VisibleMark[]>;
  /** The opaque white fills of each page whose marks are kept (`walkPage(...).whiteFills`): the figures' pictures draw
   *  them over what they hide (`figures/pdf-vector-figures.ts`). Absent for a page without any. */
  whiteFillsByPage: Map<number, VisibleMark[]>;
  /** The pages whose marks passed `MAX_VISIBLE_MARKS`: they have no column. */
  visibleOverflowPages: Set<number>;
}

/**
 * A COLUMN CUT IN THE BAND ABOVE THE TABLES, drawn from the INK.
 *
 * A page header made of two blocks side by side, above a table, would come out INTERLEAVED line by line, and two
 * neighbouring fragments could end up concatenated into a sentence that exists in neither block. `readingSegments` knows
 * how to re-read a page in bands, but stage 0 exits as soon as it finds a vector grid, so such a page would never receive
 * a cut.
 *
 * WHAT SERVES AS THE CUT HERE IS NOT AN INFERRED GUTTER. It is the edge of a cell that is REALLY PAINTED, found by
 * `findCellsByIntersection` — a box drawn in the document. No statistical threshold enters into it: we ask the ink where
 * the separation is.
 *
 * THREE GUARDS, because a wrong cut costs more than no cut:
 *   1. the cut is BOUNDED above the highest grid — below it, the lines of a table have text on both sides and the zone
 *      would swallow it;
 *   2. no fragment of the band may CROSS the cut;
 *   3. a line of the band at least must carry text on BOTH sides, without which there is nothing to untangle.
 * Guard 1 and the ink are the tables' (the painted cells); guards 2 and 3 and the choice among the edges are the
 * columns' (`columns/column-discriminant.ts#cutAlongInkedEdges`, handed in by the page assembly, 11/12/2026).
 */
function boundedCutAboveGrids(
  cutAlongInkedEdges: PageSignalRules["cutAlongInkedEdges"],
  classified: readonly ClassifiedLine[],
  fragmentsByLine: readonly Fragment[][],
  grids: readonly TableGrid[],
): { cut: number; above: number } | undefined {
  const gridTop = computeMaximum(
    grids.flatMap((grid) => grid.rowBoundaries),
    (boundary) => boundary,
  );
  const band = fragmentsByLine.filter((line) => line.every((fragment) => fragment.y > gridTop));
  if (band.length === 0) return undefined;

  // THE FILTERING PRECEDES THE CALL, AND IT IS NOT COSMETIC. `findCellsByIntersection` sweeps the candidate x AND y
  // coordinates, then, for each corner, looks for the smallest closed cell: its cost grows as the square of the product of
  // the two, and fed with a whole page it is slow. A cell located above the grid only has edges located above it:
  // restricting the input gives the SAME result for a fraction of the work.
  const aboveGrid = classified.filter((line) =>
    line.orientation === "vertical" ? line.yMin > gridTop : line.y > gridTop,
  );
  const edges = [...new Set(findCellsByIntersection(aboveGrid).flatMap((cell) => [cell.xLeft, cell.xRight]))].sort(
    (a, b) => a - b,
  );

  const cut = cutAlongInkedEdges(band, edges);
  return cut === undefined ? undefined : { cut, above: gridTop };
}

/**
 * A GRID WHOSE RUNS DO NOT FIT IS NOT A GRID.
 *
 * ⚠️ **THIS IS A SECOND OPINION, NOT A STRICTER THRESHOLD**, and that is what makes it a usable guard. The grid was
 * produced by grouping LEFT EDGES; this check counts RUNS against CELLS. The two readings are independent, and where they
 * diverge we abstain.
 *
 * `renderTableRegion` applies the same rule (`assignFragmentsToCells`) at rendering, but by then the grid's band already
 * exists, and the heading rule may abstain because the prose left outside the band no longer represents the document.
 * Deciding here costs no table — it would have been refused anyway — and the verdict is the same on runs as on glyphs,
 * whereas the detector already has the runs and would have to rebuild the glyphs.
 *
 * ZERO TOLERANCE, and it is not calibrated: a real grid leaves no run out, a false one leaves many. There is no grey zone
 * to arbitrate.
 */
function gridHoldsItsContent(grid: TableGrid, fragmentsByLine: readonly Fragment[][], merge?: MergeMap): boolean {
  const inRange = fragmentsInRowExtent(grid, fragmentsByLine.flat());
  if (inRange.length === 0) return false;
  const { ambiguous, outside } = assignFragmentsToCells(inRange, grid, merge);
  return ambiguous.length === 0 && outside.length === 0;
}

/** Does a borderless case family refuse this grid? Read on the text of its cells, each cell's fragments in reading
 *  order. */
function isRefusedByFamily(grid: TableGrid, fragmentsByLine: readonly Fragment[][]): boolean {
  const { cells } = assignFragmentsToCells(fragmentsInRowExtent(grid, fragmentsByLine.flat()), grid);
  const cellTexts = cells.map((row) =>
    row.map((cell) =>
      cell
        .map((fragment) => fragment.text)
        .join("")
        .trim(),
    ),
  );
  return refusingAlignedFamily({ cellTexts }) !== undefined;
}

/** The two-stage detector, orchestrated per page: the vector-line prefilter first (reads the grid FROM the document when
 *  real borders are drawn, highest confidence), x/y clustering on text alignment as the fallback when no usable grid of
 *  lines exists. Table detection alone, from the bytes, is the first-party `detectPdfTableGrids`
 *  (`extractor/pdf-open.ts`), which wires the column rules. */
export async function detectPdfPageSignals(
  /** The other families' verdicts, handed in (`PageSignalRules`). */
  rules: PageSignalRules,
  /** The caller's single read of the boundary: document already opened, runs already read, so a PDF is not analysed
   *  twice. Required since 11/12/2026, and the bytes no longer asked: the detector reads no document itself, since a
   *  reading takes the page reading's rules, which the page assembly hands the decoder (`extractor/pdf-read.ts`);
   *  `extractor/pdf-open.ts#readDetectorSource` reads it for the tools and tests that have bytes only. */
  source: PdfSource,
  /** Work counter, fed at the call sites — see `extraction-cost`. */
  cost?: ExtractionCost,
  /** Keep each page's visible marks, for the page columns. Off by default: nothing in production reads them yet. */
  keepMarks = false,
): Promise<PdfPageSignals> {
  const { readProseColumns } = rules;
  // THE BOUNDARY IS THE ONLY READING: runs that already carry their weight and their rotation, and operators that are
  // already decoded.
  const grids: PageTableGrid[] = [];
  const ocrLayerPages: number[] = [];
  const columnCuts: { pageIndex: number; cut: number; above?: number }[] = [];
  const boldByPage = new Map<number, Set<string>>();
  const boxesByPage = new Map<number, CellRect[]>();
  const visibleByPage = new Map<number, VisibleMark[]>();
  const whiteFillsByPage = new Map<number, VisibleMark[]>();
  const visibleOverflowPages = new Set<number>();
  const markBudget = createDocumentMarkBudget();

  const images = createImageSignals();
  for (const [pageIndex, page] of source.pages.entries()) {
    const allFragments = page.runs.map(toFragment);
    if (!page.hasText) {
      // A page with no text: the SAME reading as the `scanned-page` stage and `PdfSourcePage.hasText` (a run of spaces
      // alone is no text). Nothing to build a table from, no OCR layer, no column. Its PICTURES are still sorted and
      // kept: a cover or a full-page diagram of a document with text is published like any picture. EVERY picture is a
      // block, however small: a marker is placed before a word of its line (`pdf-page-markers.ts#markerBefore`) and this
      // page has none, so a marker would be neither published nor counted. Tried then dropped: sorting against the
      // DOCUMENT's body size. Ugly and visible (a thin rule published as a picture) rather than wrong and invisible. A
      // scan's page has no decoded operator (`pdf-open.ts`): it walks nothing and pays nothing.
      if (page.operators.length > 0)
        sortBarePageImages(
          images,
          pageIndex,
          page,
          walkPage(rules, page.operators, page.width, page.height, page.isLayerVisible).imageBoxes,
        );
      continue;
    }

    // BOLD AND ROTATION ARE ATTRIBUTES OF THE RUN, carried by the boundary.
    const bold = new Set(
      page.runs
        .filter((run) => run.weight === "bold" && run.text.trim().length > 0)
        .map((run) => positionKey(run.x, run.y, run.text)),
    );
    if (bold.size > 0) boldByPage.set(pageIndex, bold);
    // Rotated runs come out BEFORE any geometric reading: their bounding box is wrong, and the gutter is the entry guard
    // of the column discriminant.
    // A page with /Rotate is read as it is shown (`extractor/page-rotation.ts`, 17/12/2026): its table is upright here.
    const rotated = new Set(page.runs.filter((run) => run.isRotated).map((run) => positionKey(run.x, run.y, run.text)));
    const fragmentsByLine = groupFragmentsIntoVisualLines(
      rotated.size === 0
        ? allFragments
        : allFragments.filter((fragment) => !rotated.has(positionKey(fragment.x, fragment.y, fragment.text))),
    );
    if (fragmentsByLine.length === 0) {
      // Every run turned (a `/Rotate` page read unrotated, 47-GrandSoissons p29-40): no table, but its pictures are
      // sorted as on any page with text (17/12/2026: its three logos were dropped).
      if (page.operators.length > 0)
        sortTextPageImages(
          images,
          pageIndex,
          page,
          walkPage(rules, page.operators, page.width, page.height, page.isLayerVisible).imageBoxes,
          findDominantTextSize(allFragments, SIZE_STEP_PT),
        );
      continue;
    }

    const {
      segments: rawSegments,
      filled,
      imageBoxes,
      scan,
      visible,
      whiteFills,
      visibleOverflow,
    } = walkPage(rules, page.operators, page.width, page.height, page.isLayerVisible, { collectVisible: keepMarks });
    // A document-wide cap on the marks kept: past it, the next pages have no column (memory stays bounded however
    // many vector pages a document holds).
    if (!keepsPageMarks(markBudget, visible)) visibleOverflowPages.add(pageIndex);
    else if (visible !== undefined && visible.length > 0) {
      visibleByPage.set(pageIndex, visible);
      if (whiteFills !== undefined && whiteFills.length > 0) whiteFillsByPage.set(pageIndex, whiteFills);
    }
    if (visibleOverflow) visibleOverflowPages.add(pageIndex);

    // IMAGES THE SIZE OF A CHARACTER: badges on a legend line, right before their labels. They are neither paths nor
    // text: nothing but their PIXELS describes them, so we copy them. The threshold is the images', relative to the
    // page's body text (`images/pdf-page-images.ts#sortTextPageImages`). Large images do not go through this encoder: they are blocks, read from the PDF
    // structure.
    const body = findDominantTextSize(allFragments, SIZE_STEP_PT);
    sortTextPageImages(images, pageIndex, page, imageBoxes, body);
    if (isOcrLayerPage(scan)) ocrLayerPages.push(pageIndex);
    const classified = rawSegments
      .map(classifyLineSegment)
      .filter((line): line is ClassifiedLine => line !== undefined);
    // Every CLOSED rectangle the page draws: the containers the centred-pair rule measures against
    // (`paragraphs/pdf-line-breaks.ts#createCentredContainerReader`).
    const boxes = findCellsByIntersection(classified);
    if (boxes.length > 0) boxesByPage.set(pageIndex, boxes);

    // STAGE 0 — the vector grid decides alone: it reads the grid IN the document, where everything else infers it.
    // An image frame is never a grid border (`removeImageFrames`).
    // BOXES IN VOIDS: a region whose painted cells are boxes separated by voids (at least two closed cells, none touching
    // another) is a diagram or a layout of cards, not a table — `isBoxesInVoidsRegion`. It is dropped and the page flows as
    // paragraphs and images in reading order, all words kept. A page left with no region records `no-grid` and must NOT
    // fall to the alignment path. Tried and set aside: a page-wide « non-axis edge of a few points » rule, whose populations
    // overlap real tables. Known leftover: a lone box (1x1) stays a one-cell table. A curve gives no edge at all.
    const gridLines = removeImageFrames(withoutUnderlines(classified, allFragments), imageBoxes);
    // Two tables side by side, voted as one grid, are split at the gutter no rule crosses (`./side-by-side-grids.ts`);
    // never a diagram of boxes in voids, which stays whole and is dropped below. A one-column frame first gives way to
    // the grids drawn inside it (`./frame-contents.ts`).
    const built = splitSideBySideGrids(
      withFrameContents(buildGridsFromVectorLines(gridLines), gridLines, fragmentsByLine.flat()),
      gridLines,
      fragmentsByLine.flat(),
      (grid) => isBoxesInVoidsRegion(grid, boxes),
    );
    // A table ruled by rows only, each rule cut at the cells, has no vertical to vote: its grid is read from the joints
    // (`./ruled-rows.ts`, a case family), after the refinements; it merges no cell.
    const ruled = ruledRowGrids(gridLines, fragmentsByLine.flat());
    const allVectorGrids = withRuledRows(refineGrids(built, fragmentsByLine, gridLines, filled), ruled);
    const vectorGrids = allVectorGrids.filter((grid) => !isBoxesInVoidsRegion(grid, boxes));
    if (allVectorGrids.length > 0 && vectorGrids.length === 0) {
      grids.push({ pageIndex, origin: "no-grid" });
      // Every region was rejected, so nothing on this page is a table — but the page may still be prose in two columns (a
      // diagram or a banner box beside two columns of text): the gutter stage runs, and ONLY it (the alignment path stays
      // closed). Same rule as stage 3, no new threshold. WRITTEN LIMIT: a page whose region is an edge frame is accepted
      // as a one-cell table; it does not get this cut.
      const rejectedCut = readProseColumns(fragmentsByLine).proseCut();
      if (rejectedCut !== undefined) columnCuts.push({ pageIndex, cut: rejectedCut });
      continue;
    }
    if (vectorGrids.length > 0) {
      const regions = vectorGrids.map((grid) => ({
        grid,
        // A form's lines to write on leave strokes out by design: no merge there (`../refine/ruled-fields.ts`).
        merge: ruled.includes(grid)
          ? unmergedCells(grid)
          : (ruledFieldsMerge(grid, gridLines) ?? detectMergedCells(gridLines, grid)),
        ruling: rowRulingOf(grid, gridLines, boxes),
        header: headerFactsOf(grid, filled, page.runs),
      }));
      grids.push({ pageIndex, origin: "vector-borders", grid: regions[0]!.grid, merge: regions[0]!.merge, regions });
      const bounded = boundedCutAboveGrids(rules.cutAlongInkedEdges, gridLines, fragmentsByLine, vectorGrids);
      if (bounded !== undefined) columnCuts.push({ pageIndex, ...bounded });
      continue;
    }

    // STAGE 1 — is the page in bands?
    const proseColumns = readProseColumns(fragmentsByLine);
    // STAGE 2 — a repeated second line-spacing rhythm is POSITIVE proof of a table. Its absence is not proof of columns
    // (see `hasRepeatedSecondRhythm`), hence stage 3.
    const secondRhythm = proseColumns.secondRhythm();

    // STAGE 3 — positive proof of columns. A page in bands, without a table rhythm, dense enough for a statistic to mean
    // something, and of which BOTH bands carry prose.
    const proseCut = proseColumns.proseCut();
    if (proseCut !== undefined) {
      columnCuts.push({ pageIndex, cut: proseCut });
      continue;
    }

    const aligned = detectAlignedColumns(fragmentsByLine);
    if (aligned) {
      // The BORDERLESS TABLE path goes behind stage 2: without a second rhythm and without a vector grid, no grid is
      // built — this path has no real document that it reads right, and two columns of prose came within one ambiguous
      // fragment of being published as a table. The origin stays reported, only the grid is not built.
      // ⚠️ KNOWN DEFECT, NOT FIXED HERE: this path can build a band far too wide. On an invoice it took the header, the
      // title and the metadata into the band and left the last total out (contiguous interval at the top; grouping on
      // LEFT edges whereas amounts are aligned to the RIGHT at the bottom, both written in `layout/geometry.ts`). The grid
      // is then refused at rendering, but the prose fallback has lost its line structure: the line items come out as one
      // paragraph. A signal exists and is not read (the gaps inside a block and between blocks do not overlap). It is not
      // a threshold to widen: three families of error have been seen. The `vector-borders` path does not suffer from it.
      const lineRange = secondRhythm ? identifyAlignedTableLines(fragmentsByLine, aligned) : undefined;
      const candidate = lineRange
        ? buildGridFromAlignedRows(fragmentsByLine.slice(lineRange.startLine, lineRange.endLine + 1), aligned)
        : undefined;
      // The SECOND OPINION — see `gridHoldsItsContent`. A grid discarded here costs no table: it would have been refused
      // at rendering anyway.
      // Then the borderless CASE FAMILIES (`../families/index.ts`): a list set with a hanging indent is no table.
      const grid =
        candidate && gridHoldsItsContent(candidate, fragmentsByLine) && !isRefusedByFamily(candidate, fragmentsByLine)
          ? candidate
          : undefined;
      grids.push({
        pageIndex,
        origin: "alignment-no-borders",
        ...(grid && lineRange
          ? { grid, lineRange, regions: [{ grid, header: headerFactsOf(grid, filled, page.runs) }] }
          : {}),
      });
    } else if (hasWeakTabularitySignal(fragmentsByLine)) {
      // No clean grid or alignment, but real reason to suspect a table is here anyway: this case is never silently
      // skipped. Ordinary prose never reaches this branch — `hasWeakTabularitySignal` already filtered it out.
      grids.push({ pageIndex, origin: "no-grid" });
    }
    // Neither branch: ordinary prose, nothing worth reporting for this page.
  }
  return {
    grids,
    ocrLayerPages,
    columnCuts,
    boldByPage,
    inlineImagesByPage: images.inlineImagesByPage,
    blockImagesByPage: images.blockImagesByPage,
    droppedImagesByPage: images.droppedImagesByPage,
    boxesByPage,
    visibleByPage,
    whiteFillsByPage,
    visibleOverflowPages,
  };
}
