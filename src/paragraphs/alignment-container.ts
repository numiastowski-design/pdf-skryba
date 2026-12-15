/** THE CONTAINER A BLOCK'S ALIGNMENT IS MEASURED AGAINST (15/12/2026): the column the block sits in, when the page's
 *  column cuts hold one that holds every line of the block; else the document's body text area (`./body-text-area.ts`).
 *  No body text area, no container: the caller abstains.
 *
 *  A column runs between two neighbouring cuts, or between a cut and the edge of the body text area. A cut bound above an
 *  ordinate (`ColumnCut.above`) holds only for a block whose lines all stand above it, as in
 *  `./pdf-line-breaks.ts#createCentredContainerReader`, whose third and fourth steps this follows; its closed boxes and
 *  value columns are not read here (the decision of 15/12/2026 names the column and the body text area alone).
 *
 *  NOT here: the alignment itself (`./alignment.ts`). Built per page by `extractor/pdf.ts`, asked by
 *  `./pdf-paragraphs.ts#flushParagraph`. */

import type { HorizontalSpan } from "./alignment";

/** The container of the block whose lines are given, or `undefined` when the body text area is unknown. */
export const createAlignmentContainerReader =
  (cuts: readonly number[], above: number | undefined, area: HorizontalSpan | undefined) =>
  (lines: readonly (HorizontalSpan & { readonly y: number })[]): HorizontalSpan | undefined => {
    if (area === undefined) return undefined;
    if (above !== undefined && lines.some((line) => line.y < above)) return area;
    const edges = [area.left, ...cuts.filter((cut) => cut > area.left && cut < area.right), area.right];
    for (let index = 0; index < edges.length - 1; index++) {
      const column = { left: edges[index]!, right: edges[index + 1]! };
      if (lines.every((line) => line.left >= column.left && line.right <= column.right)) return column;
    }
    return area;
  };
