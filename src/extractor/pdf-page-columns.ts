/** The columns of each page of a PDF, from our reader's output: the text runs, the visible marks of the page's one walk
 *  (`./pdf-table-detector.ts#walkPage`) and the table regions it found, handed to the geometry (`layout/page-columns.ts`).
 *  Decides: what a text run's box is for the columns, and how a table region becomes an opaque block in page space.
 *  NOT here: the column rules (`layout/page-columns.ts`), the rendering of columns (a later lot: nothing reads this yet
 *  but tests and drawing tools). */

import { findPageColumns, type ColumnBox, type ColumnText, type PageColumns } from "../layout/page-columns";
import { detectPdfPageSignals, type PdfPageSignals } from "./pdf-table-detector";
import { readPdfSource, type PdfSourcePage } from "./pdf-source";

/** A run's box, from its baseline: the share of the font size below and above it. Starting values, those of the
 *  drawings (04/12/2026): a Latin font's descender and cap height. */
const DESCENT_EM = 0.22;
const ASCENT_EM = 0.78;

/** The text of a page as column boxes: rotated and blank runs left out (they do not shape a column). */
function textBoxes(page: PdfSourcePage): ColumnText[] {
  return page.runs
    .filter((run) => !run.isRotated && run.text.trim() !== "")
    .map((run) => ({
      xMin: run.x,
      xMax: run.x + run.width,
      yMin: run.y - DESCENT_EM * run.fontSize,
      yMax: run.y + ASCENT_EM * run.fontSize,
      baseline: run.y,
      fontSize: run.fontSize,
    }));
}

/** The table regions the detector found on a page, as boxes in page space. The grid's row boundaries are measured from
 *  the page's top (`fixtures` test: the region covers the table's own text). */
function tableBoxes(signals: PdfPageSignals, pageIndex: number, page: PdfSourcePage): ColumnBox[] {
  const top = (page.bottom ?? 0) + page.height;
  return signals.grids
    .filter((grid) => grid.pageIndex === pageIndex)
    .flatMap((grid) => grid.regions ?? (grid.grid === undefined ? [] : [{ grid: grid.grid }]))
    .flatMap(({ grid }) => {
      if (grid.colBoundaries.length === 0 || grid.rowBoundaries.length === 0) return [];
      let xMin = Infinity;
      let xMax = -Infinity;
      let yMin = Infinity;
      let yMax = -Infinity;
      for (const x of grid.colBoundaries) {
        xMin = Math.min(xMin, x);
        xMax = Math.max(xMax, x);
      }
      for (const row of grid.rowBoundaries) {
        yMin = Math.min(yMin, top - row);
        yMax = Math.max(yMax, top - row);
      }
      return [{ xMin, xMax, yMin, yMax }];
    });
}

/** The columns of one page of an already-read document. */
export function pageColumnsOf(page: PdfSourcePage, pageIndex: number, signals: PdfPageSignals): PageColumns {
  const bottom = page.bottom ?? 0;
  return findPageColumns({
    page: { xMin: 0, xMax: page.width, yMin: bottom, yMax: bottom + page.height },
    texts: textBoxes(page),
    marks: signals.visibleByPage.get(pageIndex) ?? [],
    tables: tableBoxes(signals, pageIndex, page),
  });
}

/** The columns of every page of a PDF, from its bytes: for tests and drawing tools. */
export async function detectPdfPageColumns(bytes: Uint8Array): Promise<PageColumns[]> {
  const source = await readPdfSource(bytes, { shouldKeepOperators: (_pageIndex, runs) => runs.length > 0 });
  const signals = await detectPdfPageSignals(bytes, source);
  return source.pages.map((page, pageIndex) => pageColumnsOf(page, pageIndex, signals));
}
