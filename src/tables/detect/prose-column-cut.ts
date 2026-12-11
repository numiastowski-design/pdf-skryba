/** The prose-column verdict the table detector asks for, and the cut it draws from it. The three rules are the column
 *  module's (`columns/column-discriminant.ts`, given out together as `proseColumnRules` by `columns/index.ts`): the
 *  detector's caller HANDS THEM IN (`extractor/pdf-open.ts`), so the column rules never decide inside the table module
 *  unseen, and the table module imports nothing of the column module.
 *  Called by: the detector (`./pdf-table-detector.ts`). */

import type { Fragment } from "doc-ir/internal";

/** What the detector asks of the column module, one function per stage of the table-or-columns question. */
export interface ProseColumnRules {
  /** Stage 1: the abscissa where the page cuts into two bands, if it does. */
  detectColumnGutter(fragmentsByLine: readonly Fragment[][]): { cut: number } | undefined;
  /** Stage 2: a repeated second line-spacing rhythm, positive proof of a table. */
  hasRepeatedSecondRhythm(fragmentsByLine: readonly Fragment[][]): boolean;
  /** Stage 3: both bands of the cut carry wrapped prose, positive proof of columns. */
  looksLikeTextColumns(fragmentsByLine: readonly Fragment[][], cut: number): boolean;
}

/** The cut of a page read as two columns of prose: a gutter, no repeated second line rhythm (a table's), and prose on both
 *  sides. `secondRhythm` is a thunk so the rhythm is only measured once a gutter exists. */
export function proseColumnCut(
  proseColumns: ProseColumnRules,
  fragmentsByLine: readonly Fragment[][],
  gutter: { cut: number } | undefined,
  secondRhythm: () => boolean,
): number | undefined {
  return gutter && !secondRhythm() && proseColumns.looksLikeTextColumns(fragmentsByLine, gutter.cut)
    ? gutter.cut
    : undefined;
}
