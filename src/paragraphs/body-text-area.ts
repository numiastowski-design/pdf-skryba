/** THE BODY TEXT AREA, measured on the whole DOCUMENT: the last-resort container of the centred-pair rule
 *  (`./pdf-line-breaks.ts#createCentredContainerReader`). The margins hold for every page, and a page carrying only a
 *  centred title would otherwise define its area as that title. No constant: the leftmost and rightmost edges of the
 *  body-size text, furniture, turned runs and detected grids excluded.
 *  In the paragraph module since 11/12/2026 (split from `extractor/pdf-document-scale.ts`, which still gathers the
 *  document's decisions): the area is read by the paragraphs alone. NOT here: which sizes are the body (`headings/`,
 *  handed in as `isBodySize`).
 *
 *  WRITTEN LIMIT (17/12/2026): ONE area for a document whose pages differ in format. 47-GrandSoissons sets pages 1 to
 *  28 portrait (595 pt wide) and pages 29 on turned landscape (/Rotate 90, 842 pt): their text lends the area its
 *  right edge, 643.8 pt, wider than a portrait page, and a short line of p23 reads « centred » in it. Tried that day:
 *  one area per page format (width × height as read). On the 193 fixture PDFs it changed 134 pages of 8 documents
 *  (06-sshrcs, 12-orn, 11-pmogo, 19-pmogo, 10-pco, 08-tbs, 18-rapport, 10-lpc): page numbers then set right as on
 *  the page, but quotes and a heading set right too, 10 pages re-cut their paragraphs, one changed its word order.
 *  Not a small fix: the area feeds the centred pairs, the alignment, the break families and the pictures. Kept
 *  document-wide until that change is judged page by page. */

import type { PositionedItem } from "../model";
import { isInBand, type GridBand } from "../layout";

/** The leftmost and rightmost edges of the body-size text of the whole document, or `undefined` when there is none. */
export const bodyTextAreaOf = <T extends PositionedItem>(
  items: readonly T[][],
  bandsByPage: readonly (readonly GridBand[])[],
  furniture: ReadonlySet<T>,
  isBodySize: (size: number) => boolean,
): { left: number; right: number } | undefined => {
  let areaLeft = Infinity;
  let areaRight = -Infinity;
  for (const [pageIndex, pageItems] of items.entries()) {
    const bands = bandsByPage[pageIndex] ?? [];
    for (const run of pageItems) {
      if (furniture.has(run) || run.isRotated || run.text.trim().length === 0 || !isBodySize(run.fontSize)) continue;
      if (isInBand(run.y + run.fontSize / 2, bands)) continue;
      areaLeft = Math.min(areaLeft, run.x);
      areaRight = Math.max(areaRight, run.x + run.width);
    }
  }
  return areaRight > areaLeft ? { left: areaLeft, right: areaRight } : undefined;
};
