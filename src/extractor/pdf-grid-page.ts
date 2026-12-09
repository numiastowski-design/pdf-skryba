/** A page read on its 5 mm grid (`./pdf-grid-rows.ts`): its lines fall into sections, a section of one column gives its
 *  paragraphs, a section of side-by-side cells gives a `columns` block of the paragraphs of each cell. A TRIAL of
 *  09/12/2026 (branch `essai-quadrillage-app`).
 *  NOT here: which page goes this way (`./pdf-page-stages.ts#gridPage`), the paragraphs themselves (`./pdf-paragraphs.ts`). */

import type { IRBlock } from "doc-ir";
import { gridSections } from "./pdf-grid-rows";
import { groupItemsIntoLines } from "./pdf-lines";
import type { PositionedItem } from "./pdf-model";

/**
 * The blocks of a page read on its grid, or `undefined` when no line of it holds two pieces an empty square apart: the
 * page then has nothing side by side for the grid to say.
 *
 * Every section and every cell is read against the right edge of the PAGE's text (`containerRight`): a section of three
 * lines measured on its own would take its widest line for a full one and join it to the next (« • Animation … (Miro,
 * Klaxoon) • Prototyping Axure »).
 */
export function gridPageBlocks<T extends PositionedItem>(
  items: readonly T[],
  toBlocks: (segment: T[][], containerRight: number) => IRBlock[],
): IRBlock[] | undefined {
  const lines = groupItemsIntoLines(items).map((line) => [...line].sort((a, b) => a.x - b.x));
  const sections = gridSections(lines);
  if (sections.every((section) => section.length === 1)) return undefined;
  const written = items.filter((item) => item.isRotated !== true && item.text.trim() !== "");
  const right = Math.max(...written.map((item) => item.x + item.width));
  return sections.flatMap((section): IRBlock[] =>
    section.length === 1
      ? toBlocks(section[0]!, right)
      : [{ kind: "columns", cells: section.map((cell) => toBlocks(cell, right)) }],
  );
}
