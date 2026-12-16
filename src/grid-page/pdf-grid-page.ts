/** A page read on its 5 mm grid (`./pdf-grid-rows.ts`): its lines fall into sections, a section of one column gives its
 *  paragraphs, a section of side-by-side cells gives a `columns` block of the paragraphs of each cell; and which column
 *  cuts leave a page to the grid (`cutsLeaveGrid`). A TRIAL of 09/12/2026 (branch `essai-quadrillage-app`).
 *  In the grid-page module since 11/12/2026 (moved from `extractor/`), with its rows: `LABEL_COLUMN_SHARE` is its own.
 *  NOT here: the other conditions of a page going this way (`extractor/pdf-page-stages.ts#gridPage`), the paragraphs themselves
 *  (`paragraphs/pdf-paragraphs.ts`). */

import { computeMaximum, computeMinimum } from "../util";
import type { IRBlock } from "doc-ir";
import type { GridRule } from "./families";
import { cutsReadByTables, gridReading } from "./pdf-grid-rows";
import { groupItemsIntoLines } from "../lines";
import type { PositionedItem } from "../model";

/** A cut this far into the page's text, or less (a share of its width, from its left edge), parts a column of labels from
 *  their text. THE TWO POPULATIONS (09/12/2026, the cut pages of 121 PDFs, the grid let on every one and each page looked
 *  at): the label columns — 18 pages of five CVs, « Responsabilités | … », and the acronyms of leeds p67 — have all their
 *  cuts at 0.11 to 0.23; the nearest page the grid made worse has a cut at 0.30 (leeds p46, a glossary read as a table),
 *  then 0.32 (scientific two-column pages) and 0.39 (leeds p16, heading numbers in the margin). Missed, written: a
 *  glossary with a second cut further right (leeds p47, p48) and a list of names at 0.26 (leeds p69). Starting value to
 *  calibrate. */
const LABEL_COLUMN_SHARE = 0.25;

/** The left and right edges of a page's text: those of its written, upright items. */
function textEdges(items: readonly PositionedItem[]): { left: number; right: number } {
  const written = items.filter((item) => item.isRotated !== true && item.text.trim() !== "");
  return {
    left: computeMinimum(written, (item) => item.x),
    right: computeMaximum(written, (item) => item.x + item.width),
  };
}

/** The page's lines, each one's items left to right. */
const sortedLines = <T extends PositionedItem>(items: readonly T[]): T[][] =>
  groupItemsIntoLines(items).map((line) => [...line].sort((a, b) => a.x - b.x));

/** True when the grid may read a page with these column cuts: none, all of them in the left quarter of the page's
 *  text (`LABEL_COLUMN_SHARE`), or only cuts the table families' columns draw (`./pdf-grid-rows.ts#cutsReadByTables`,
 *  read with the page's thin rules). */
export function cutsLeaveGrid(
  cuts: readonly number[],
  items: readonly PositionedItem[],
  rules: readonly GridRule[] = [],
): boolean {
  if (cuts.length === 0) return true;
  const { left, right } = textEdges(items);
  if (right > left && cuts.every((cut) => (cut - left) / (right - left) <= LABEL_COLUMN_SHARE)) return true;
  return cutsReadByTables(sortedLines(items), cuts, { textRight: right, rules });
}

/**
 * The blocks of a page read on its grid, or `undefined` when no line of it holds two pieces an empty square apart: the
 * page then has nothing side by side for the grid to say. `rules`, the page's thin horizontal rules
 * (`./pdf-grid-rules.ts`), are what the table families read (a signature block's lines): rows one reads are one table.
 *
 * Every section and every cell is read against the right edge of the PAGE's text (`containerRight`): a section of three
 * lines measured on its own would take its widest line for a full one and join it to the next (« • Animation … (Miro,
 * Klaxoon) • Prototyping Axure »).
 */
export function gridPageBlocks<T extends PositionedItem>(
  items: readonly T[],
  toBlocks: (segment: T[][], containerRight: number) => IRBlock[],
  rules: readonly GridRule[] = [],
): IRBlock[] | undefined {
  const lines = sortedLines(items);
  // Whether the page goes to the grid is the general rule's call, families aside: a page whose only side-by-side rows a
  // family reads whole (06-homes p9, a term and its wrapping definition) stays on the grid, where those rows are
  // paragraphs; let go, the next stage read them as a table of three columns.
  // Read once (`gridReading`): the decision is the rows' own, the sections are the families'.
  const { right } = textEdges(items);
  const { sections, hasSideBySideRow } = gridReading(lines, { textRight: right, rules });
  if (!hasSideBySideRow) return undefined;
  return sections.flatMap((section): IRBlock[] => {
    if (!Array.isArray(section))
      return [
        {
          kind: "table",
          rows: section.table.map((row) => ({ cells: row.map((cell) => ({ blocks: toBlocks(cell, right) })) })),
        },
      ];
    return section.length === 1
      ? toBlocks(section[0]!, right)
      : [{ kind: "columns", cells: section.map((cell) => toBlocks(cell, right)) }];
  });
}
