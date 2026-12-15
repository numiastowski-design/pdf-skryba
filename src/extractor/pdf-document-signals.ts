/** The document's second reading (`../tables#readPageSignals`), indexed by page, and what is drawn from its visible marks
 *  before they are dropped: the vector figures, the painted bullets, the trim box.
 *  Decides: nothing. Called by: `./pdf.ts`. */
import type { PdfTableDetection } from "../layout";
import type { ExtractionCost } from "./extraction-cost";
import { readPageSignals } from "./pdf-open";
import type { EncodeBudget } from "../images";
import type { PdfSource } from "./pdf-source";
import type { PageTableGrid, PdfPageSignals } from "../tables";
import type { MarkBox, VisibleMark } from "./pdf-visible-marks";
import { findTrimBox } from "../furniture";
import { figurePictures } from "./pdf-figure-pictures";
import type { DeclaredZone } from "../model";
import { drawnBulletCandidates } from "../lists";
import { documentZones } from "../rows";
import { pageVectorFigures, tableBoxesOf, type PageVectorFigure } from "../figures";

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
}

/** The document's second reading, indexed by page. */
export const readSignals = async (
  source: PdfSource,
  cost: ExtractionCost,
  encodeBudget: EncodeBudget,
): Promise<DocumentSignals> => {
  const signals = await readPageSignals(source, cost);
  const gridByPage = new Map(signals.grids.map((grid) => [grid.pageIndex, grid]));
  const cutByPage = new Map(signals.columnCuts.map((cut) => [cut.pageIndex, cut]));
  const tableDetections: PdfTableDetection[] = signals.grids.map(({ pageIndex, origin }) => ({ pageIndex, origin }));
  const zonesByPage = documentZones(source.pages, signals);
  const bulletsByPage = new Map<number, VisibleMark[]>();
  const trimByPage = new Map<number, MarkBox>();
  const figuresByPage = new Map<number, PageVectorFigure[]>();
  source.pages.forEach((page, pageIndex) => {
    const marks = signals.visibleByPage.get(pageIndex) ?? [];
    const tables = tableBoxesOf(gridByPage.get(pageIndex));
    const figures = pageVectorFigures(page.runs, marks, page, tables, figurePictures(page, encodeBudget));
    if (figures.length > 0) figuresByPage.set(pageIndex, figures);
    const bullets = drawnBulletCandidates(signals.visibleByPage.get(pageIndex) ?? []);
    if (bullets.length > 0) bulletsByPage.set(pageIndex, bullets);
    const trim = findTrimBox(signals.visibleByPage.get(pageIndex) ?? [], { ...page, bottom: page.bottom ?? 0 });
    if (trim !== undefined) trimByPage.set(pageIndex, trim);
  });
  // The marks have served: dropped now, not kept for the whole extraction (the bullet candidates alone stay).
  signals.visibleByPage.clear();
  return { signals, gridByPage, cutByPage, tableDetections, zonesByPage, bulletsByPage, trimByPage, figuresByPage };
};
