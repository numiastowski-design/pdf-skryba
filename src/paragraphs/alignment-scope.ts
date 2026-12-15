/** WHAT KEEPS AN ALIGNMENT (15/12/2026): paragraphs and headings of the page's flow, and of its columns; never a table
 *  cell, never a list item. A page plan publishes some prose as a table — a picture with the text beside it, a row of
 *  numbered items — through the same paragraph reader as the flow, which measured those blocks against the page's
 *  container, not the cell's. The cell's own container is not known here, so its blocks keep none, at any depth (a list
 *  or a table inside). A list item keeps none either (decided rule): an unmarked continuation pulled into an item
 *  (`lists/list.ts#collectOrderedPieces`) had measured its own alignment, « right » for an indented line ending at the
 *  margin (review of 15/12/2026).
 *
 *  NOT here: the alignment itself (`./alignment.ts`), nor its container (`./alignment-container.ts`).
 *  Called by: `extractor/pdf-page-stages.ts`, on the blocks of the stages that ask for an alignment. */

import type { IRBlock } from "doc-ir";

/** The block with `map` applied to each block it holds directly; a block that holds none, as it is. */
const mapChildren = (block: IRBlock, map: (child: IRBlock) => IRBlock): IRBlock => {
  switch (block.kind) {
    case "list":
      return { ...block, items: block.items.map((item) => item.map(map)) };
    case "table":
      return {
        ...block,
        rows: block.rows.map((row) => ({
          ...row,
          cells: row.cells.map((cell) => ({ ...cell, blocks: cell.blocks.map(map) })),
        })),
      };
    case "columns":
      return { ...block, cells: block.cells.map((cell) => cell.map(map)) };
    case "section":
    case "footnote":
      return { ...block, blocks: block.blocks.map(map) };
    default:
      return block;
  }
};

/** The block and every block it holds, each alignment removed. */
const unaligned = (block: IRBlock): IRBlock => {
  if ((block.kind === "paragraph" || block.kind === "heading") && block.align !== undefined) {
    const { align: _dropped, ...rest } = block;
    return rest;
  }
  return mapChildren(block, unaligned);
};

/** The block, every table or list it is or holds stripped of the alignments its cells and items measured. */
const unalignedInTablesAndLists = (block: IRBlock): IRBlock =>
  block.kind === "table" || block.kind === "list" ? unaligned(block) : mapChildren(block, unalignedInTablesAndLists);

/** The blocks, every table and list among them, at any depth, stripped of the alignments their blocks measured. */
export const withoutAlignmentInTablesAndLists = (blocks: readonly IRBlock[]): IRBlock[] =>
  blocks.map(unalignedInTablesAndLists);
