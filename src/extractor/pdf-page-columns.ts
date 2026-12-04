/** The columns of each page of a PDF, from our reader's output: the text runs, the visible marks of the page's one walk
 *  (`./pdf-table-detector.ts#walkPage`) and the table regions it found, handed to the geometry (`layout/page-columns.ts`).
 *  Decides: what a text run's box is for the columns, and which box a table region is (its outer boundaries, as the
 *  detector gives them: no growth, no correction).
 *  Written limit: the page starts at x = 0 (`PdfSourcePage` carries no left edge), so a CropBox shifted in x cuts the
 *  content on the right and the rule abstains there.
 *  NOT here: the column rules (`layout/page-columns.ts`), the reading of a page on its zones (`pdf-bands.ts`), which
 *  `pdf.ts` asks for with the zones made here. */

import {
  findPageColumns,
  type ColumnBox,
  type ColumnLine,
  type ColumnText,
  type PageColumns,
} from "../layout/page-columns";
import type { DeclaredZone } from "./pdf-bands";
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

/** The table regions the detector found on a page, as boxes, exactly as given: a grid's boundaries are already in
 *  default user space (y upwards), the space of the text runs and of the marks. Tried then dropped: reading the row
 *  boundaries from the page's top, which put each region at the mirrored height, over another table or over prose
 *  (`pdf-page-columns.fixtures.test.ts`). */
export function tableBoxes(signals: PdfPageSignals, pageIndex: number): ColumnBox[] {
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
        yMin = Math.min(yMin, row);
        yMax = Math.max(yMax, row);
      }
      return [{ xMin, xMax, yMin, yMax }];
    });
}

/** The columns of one page of an already-read document. */
export function pageColumnsOf(page: PdfSourcePage, pageIndex: number, signals: PdfPageSignals): PageColumns {
  if (signals.visibleOverflowPages.has(pageIndex)) return { corridors: [], columns: [] };
  const bottom = page.bottom ?? 0;
  return findPageColumns({
    page: { xMin: 0, xMax: page.width, yMin: bottom, yMax: bottom + page.height },
    texts: textBoxes(page),
    marks: signals.visibleByPage.get(pageIndex) ?? [],
    tables: tableBoxes(signals, pageIndex),
  });
}

/** The column zones of a page, for the band reading (`pdf-bands.ts#readingZones`): the tallest line makes a zone, the
 *  lines that overlap it join its cuts. Written limit: a shorter line inside a zone cuts the zone's whole height (nested
 *  columns are not built). */
export function declaredZones(columns: readonly ColumnLine[]): DeclaredZone[] {
  const zones: { top: number; bottom: number; cuts: number[] }[] = [];
  for (const line of [...columns].sort((a, b) => b.top - b.bottom - (a.top - a.bottom) || a.x - b.x)) {
    const zone = zones.find((candidate) => line.top > candidate.bottom && line.bottom < candidate.top);
    if (zone === undefined) zones.push({ top: line.top, bottom: line.bottom, cuts: [line.x] });
    else zone.cuts.push(line.x);
  }
  return zones.map((zone) => ({ ...zone, cuts: [...zone.cuts].sort((a, b) => a - b) }));
}

/** The columns of every page of a PDF, from its bytes: for tests and drawing tools. */
export async function detectPdfPageColumns(bytes: Uint8Array): Promise<PageColumns[]> {
  const source = await readPdfSource(bytes, { shouldKeepOperators: (_pageIndex, runs) => runs.length > 0 });
  const signals = await detectPdfPageSignals(bytes, source, undefined, true);
  return source.pages.map((page, pageIndex) => pageColumnsOf(page, pageIndex, signals));
}
