/** Which of the two cuts a page is read on: the painted one, or the document's gutter, decided on whether it actually
 *  separates the text.
 *  NOT here: where either cut comes from (`tables/detect/pdf-table-detector.ts` paints, `columns/gutter.ts` infers), nor the
 *  band reading that uses it (`reading/pdf-bands.ts`). */

import type { DeclaredZone } from "../model/zones";
import type { PdfTextRun } from "../extractor/pdf-source";

/** A column cut: its abscissa, and the bound above which it holds. */
export interface ColumnCut {
  cut: number;
  above?: number;
  /** Every cut of the document, ascending, when it has more than one; `cut` is one of them. Absent on a painted cut:
   *  a cell edge speaks of its cell, not of the gutters of the rest of the document. */
  all?: readonly number[];
  /** The column zones the page columns declared (`pdf-page-columns.ts`): when present, the page is read on them and no
   *  zone is guessed (`reading/pdf-bands.ts#readingZones`). */
  zones?: readonly DeclaredZone[];
}

/** Whether an inked run crosses the abscissa `x`, above the bound `above` when there is one. Above, not below: the band
 *  reading only looks at the lines above the bound, and y grows upwards in PDF user space. */
const crossesText = (pageItems: readonly PdfTextRun[], x: number, above: number | undefined): boolean =>
  pageItems.some(
    (run) =>
      run.text.trim().length > 0 && (above === undefined || run.y >= above) && run.x < x && run.x + run.width > x,
  );

/** The cut the page is read on: the painted one when it separates the text, else the document's gutter, else the
 *  painted one all the same. */
export const pageColumnCut = (
  pageItems: readonly PdfTextRun[],
  painted: ColumnCut | undefined,
  gutter: { cut: number; all: readonly number[] } | undefined,
): ColumnCut | undefined => {
  // The two cuts are not arbitrated on their origin but on whether the cut separates the text: a cut a fragment
  // crosses separates nothing. Tried then dropped: the painted cut always winning; a small chart on a two-column page
  // paints a stroke unrelated to the columns, and that stroke won.
  if (painted !== undefined && !crossesText(pageItems, painted.cut, painted.above)) return painted;
  if (gutter === undefined) return painted;
  return { cut: gutter.cut, ...(gutter.all.length > 1 ? { all: gutter.all } : {}) };
};
