/** The document's second reading (`../tables#readPageSignals`), indexed by page, and what is drawn from its visible marks
 *  before they are dropped: the vector figures, the painted bullets, the trim box, the thin horizontal rules.
 *  Decides: nothing. Called by: `./pdf.ts`. */
import { computeGridBand, type GridBand, type PdfTableDetection } from "../layout";
import type { ExtractionCost } from "./extraction-cost";
import { readPageSignals } from "./pdf-open";
import type { EncodeBudget } from "../images";
import type { PdfSource } from "./pdf-source";
import { watermarkWordReader } from "./pdf-watermark-word";
import { withCardGrids, type PageTableGrid, type PdfPageSignals } from "../tables";
import type { MarkBox, VisibleMark } from "./pdf-visible-marks";
import { findTrimBox } from "../furniture";
import { figurePictures } from "./pdf-figure-pictures";
import type { DeclaredZone } from "../model";
import { drawnBulletCandidates } from "../lists";
import { documentZones } from "../rows";
import { gridRulesOf, type GridRule } from "../grid-page";
import { pageVectorFigures, tableBoxesOf, type PageVectorFigure } from "../figures";
import { paintBoxes, type FrameBox } from "../page-plan";

/** What the second reading of the document signals (grids, cuts, bold, boxes...), indexed by page. */
export interface DocumentSignals {
  readonly signals: PdfPageSignals;
  readonly gridByPage: Map<number, PageTableGrid>;
  readonly cutByPage: Map<number, PdfPageSignals["columnCuts"][number]>;
  readonly tableDetections: PdfTableDetection[];
  /** The column zones of each page, from what is visible on it (`pdf-page-columns.ts`). */
  readonly zonesByPage: Map<number, DeclaredZone[]>;
  /** The small round fills of each page that may be painted bullets (`lists/pdf-drawn-bullets.ts`), kept when the other
   *  marks are dropped. */
  readonly bulletsByPage: Map<number, VisibleMark[]>;
  /** The finished page each page's crop marks draw, when all four corners say it alike (`furniture/pdf-trim-marks.ts`). */
  readonly trimByPage: Map<number, MarkBox>;
  /** The vector figures of each page (`pdf-vector-figures.ts`), drawn from the marks before they are dropped. */
  readonly figuresByPage: Map<number, PageVectorFigure[]>;
  /** The thin horizontal rules of each page (`grid-page/pdf-grid-rules.ts`), kept when the other marks are dropped: a
   *  signature block's lines (`grid-page/families/signature-block.ts`). */
  readonly rulesByPage: Map<number, GridRule[]>;
  /** The closed rectangles of each page, each with what its visible marks draw on it (`page-plan/pdf-drawn-frames.ts`),
   *  measured before the marks are dropped: the drawn frames of the flow are read on them. */
  readonly framesByPage: Map<number, FrameBox[]>;
  /** The word each page's diagonal watermark spells, where the document's own fonts name its letters
   *  (`./pdf-watermark-word.ts`). */
  readonly watermarkByPage: Map<number, string>;
}

/** The document's second reading, indexed by page. */
export const readSignals = async (
  source: PdfSource,
  cost: ExtractionCost,
  encodeBudget: EncodeBudget,
): Promise<DocumentSignals> => {
  // A grid of stat cards is a region of its page before anyone reads the regions (`tables/detect/card-grids.ts`).
  const signals = withCardGrids(await readPageSignals(source, cost), source.pages);
  const gridByPage = new Map(signals.grids.map((grid) => [grid.pageIndex, grid]));
  const cutByPage = new Map(signals.columnCuts.map((cut) => [cut.pageIndex, cut]));
  const tableDetections: PdfTableDetection[] = signals.grids.map(({ pageIndex, origin }) => ({ pageIndex, origin }));
  const zonesByPage = documentZones(source.pages, signals);
  const bulletsByPage = new Map<number, VisibleMark[]>();
  const trimByPage = new Map<number, MarkBox>();
  const figuresByPage = new Map<number, PageVectorFigure[]>();
  const rulesByPage = new Map<number, GridRule[]>();
  const framesByPage = new Map<number, FrameBox[]>();
  const watermarkByPage = new Map<number, string>();
  const readWatermark = watermarkWordReader(source.document);
  source.pages.forEach((page, pageIndex) => {
    const marks = signals.visibleByPage.get(pageIndex) ?? [];
    const tables = tableBoxesOf(gridByPage.get(pageIndex));
    const figures = pageVectorFigures(page.runs, marks, page, tables, figurePictures(page, encodeBudget), {
      whiteFills: signals.whiteFillsByPage.get(pageIndex) ?? [],
      lostTexts: page.lostTexts ?? [],
    });
    if (figures.length > 0) figuresByPage.set(pageIndex, figures);
    const bullets = drawnBulletCandidates(signals.visibleByPage.get(pageIndex) ?? []);
    if (bullets.length > 0) bulletsByPage.set(pageIndex, bullets);
    const trim = findTrimBox(signals.visibleByPage.get(pageIndex) ?? [], { ...page, bottom: page.bottom ?? 0 });
    if (trim !== undefined) trimByPage.set(pageIndex, trim);
    const rules = gridRulesOf(marks);
    if (rules.length > 0) rulesByPage.set(pageIndex, rules);
    const watermark = readWatermark(marks);
    if (watermark !== undefined) watermarkByPage.set(pageIndex, watermark);
    const boxes = closedBoxesOf(signals, pageIndex);
    if (boxes.length > 0) framesByPage.set(pageIndex, paintBoxes(boxes, marks));
  });
  // The marks have served: dropped now, not kept for the whole extraction (the bullet candidates alone stay).
  signals.visibleByPage.clear();
  signals.whiteFillsByPage.clear();
  return {
    signals,
    gridByPage,
    cutByPage,
    tableDetections,
    zonesByPage,
    bulletsByPage,
    trimByPage,
    figuresByPage,
    rulesByPage,
    framesByPage,
    watermarkByPage,
  };
};

/** The vertical reach of the grids detected on each page, measured once: the furniture detection uses it never to take a
 *  table header for a page footer, the heading detection to leave out the sizes of a table, the fractions to leave a cell
 *  alone, and the rendering of a page to know what is not prose. */
export const gridBandsOf = (signals: DocumentSignals, pageCount: number): GridBand[][] =>
  Array.from({ length: pageCount }, (_, pageIndex) =>
    (signals.gridByPage.get(pageIndex)?.regions ?? []).map((region) => computeGridBand(region.grid)),
  );

/** The closed rectangles drawn on a page, as the centred-pair rule and the framed blocks read them, each with what is
 *  drawn on it (`page-plan/pdf-drawn-frames.ts#paintBoxes`). */
export const boxesOfPage = (signals: DocumentSignals, pageIndex: number): FrameBox[] =>
  signals.framesByPage.get(pageIndex) ?? [];

/** The closed rectangles of a page (`tables#boxesByPage`), as boxes. */
const closedBoxesOf = (signals: PdfPageSignals, pageIndex: number): FrameBox[] =>
  (signals.boxesByPage.get(pageIndex) ?? []).map((cell) => ({
    left: cell.xLeft,
    right: cell.xRight,
    bottom: cell.yBottom,
    top: cell.yTop,
  }));
