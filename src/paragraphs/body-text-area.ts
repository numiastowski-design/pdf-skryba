/** THE BODY TEXT AREA, measured on the whole DOCUMENT: the last-resort container of the centred-pair rule
 *  (`./pdf-line-breaks.ts#createCentredContainerReader`). The margins hold for every page, and a page carrying only a
 *  centred title would otherwise define its area as that title. No constant: the leftmost and rightmost edges of the
 *  body-size text, furniture, turned runs and detected grids excluded.
 *  In the paragraph module since 11/12/2026 (split from `extractor/pdf-document-scale.ts`, which still gathers the
 *  document's decisions): the area is read by the paragraphs alone. NOT here: which sizes are the body (`headings/`,
 *  handed in as `isBodySize`). */

import type { PositionedItem } from "../extractor/pdf-model";
import { isInBand, type GridBand } from "../layout/grid-band";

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
