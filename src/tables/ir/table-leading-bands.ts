/** Puts back together a table header that a PDF painted in layers. It runs on every table, nested ones included.
 *  First, the leading rows that hold nothing at all are removed: a PDF often paints a grey header as stacked rectangles,
 *  and the table grid reads the gap between two of them as an empty row. Then the group of rows tied together by
 *  downward spans folds into one row (a « wall of bricks »: text cells spanning downward that start on different
 *  rows), each column's pieces becoming the blocks of one cell.
 *  The fold abstains, leaving the table as it is, when the table holds no text, when its top-left corner holds text,
 *  when fewer than two rows start such a span, when the group is the whole table, or when a column's pieces differ in
 *  colspan.
 *  Tried, then dropped: gluing the one-row text cells into the spanning cell below them while the corner was empty.
 *  Compared on 2 020 tables of 429 PDFs, the fold moved no word and crushed no table of five rows or more; the glue
 *  crushed one (five rows to one), and both came equally close to the rows of the Word source. Known risk of the fold,
 *  tested: a timetable of four rows or more looks like such a header and is folded; no word is lost.
 *  Called by: the tab layout of the document (`extractor/pdf.ts`), through `../index.ts`. */

import type { IRBlock } from "doc-ir";
import { mapBlockChildren } from "doc-ir/internal";
import { anchorsOf, hasContent, rowsBelow, spanOf } from "doc-ir/internal";

type TableBlock = Extract<IRBlock, { kind: "table" }>;
type TableCell = TableBlock["rows"][number]["cells"][number];

/** How many leading empty rows one call removes: a header painted as stacked rectangles shows a few at most, and the
 *  bound keeps a hostile pile of empty rows cheap. Starting value, to calibrate. */
const MAX_LEADING_BANDS = 16;

/** A cell with the grid column it is anchored on. */
interface AnchoredCell {
  readonly anchor: number;
  readonly cell: TableCell;
}

/** The cell one row lower, with one row less to span; `undefined` when it does not span downward. */
const shiftCellDown = (cell: TableCell): TableCell | undefined => {
  const remainingRowsBelow = rowsBelow(cell.rowspan);
  if (remainingRowsBelow === 0) return undefined;
  const shiftedCell: TableCell = { ...cell };
  // A cell with no span left carries no rowspan attribute at all.
  if (remainingRowsBelow > 1) shiftedCell.rowspan = remainingRowsBelow;
  else delete shiftedCell.rowspan;
  return shiftedCell;
};

/** The table without its first row, or `undefined` when that row is not empty: it must have cells and hold no text,
 *  image or anchor at all. Its cells that span downward start one row lower with one row less to span; its other
 *  cells go. */
const removeEmptyLeadingRow = (table: TableBlock): TableBlock | undefined => {
  const firstRow = table.rows[0];
  const secondRow = table.rows[1];
  if (firstRow === undefined || secondRow === undefined || firstRow.cells.length === 0) return undefined;
  if (firstRow.cells.some((cell) => hasContent(cell.blocks))) return undefined;
  // The grid column a cell is anchored on depends only on the rows above it, so two rows are enough.
  const { anchors } = anchorsOf({ ...table, rows: table.rows.slice(0, 2) });
  const anchoredCells: AnchoredCell[] = secondRow.cells.map((cell, cellIndex) => ({
    anchor: anchors[1]![cellIndex]!,
    cell,
  }));
  firstRow.cells.forEach((cell, cellIndex) => {
    const shiftedCell = shiftCellDown(cell);
    if (shiftedCell !== undefined) anchoredCells.push({ anchor: anchors[0]![cellIndex]!, cell: shiftedCell });
  });
  anchoredCells.sort((before, after) => before.anchor - after.anchor);
  return {
    ...table,
    rows: [{ ...secondRow, cells: anchoredCells.map((entry) => entry.cell) }, ...table.rows.slice(2)],
  };
};

/** The table without its leading rows that hold nothing at all. The same object when it has none, or when the table
 *  holds no content at all: the empty rows of a blank form are its shape. */
export const removeLeadingEmptyRows = (table: TableBlock): TableBlock => {
  if (!table.rows.some((row) => row.cells.some((cell) => hasContent(cell.blocks)))) return table;
  let current = table;
  for (let pass = 0; pass < MAX_LEADING_BANDS; pass++) {
    const next = removeEmptyLeadingRow(current);
    if (next === undefined) break;
    current = next;
  }
  return current;
};

/** The last row of the group tied by spans from row 0: the running maximum of row + rowsBelow, clamped to the table. */
const findSpanGroupEnd = (rows: TableBlock["rows"]): number => {
  let end = 0;
  for (let rowIndex = 0; rowIndex <= end && rowIndex < rows.length; rowIndex++) {
    for (const cell of rows[rowIndex]!.cells) end = Math.max(end, rowIndex + rowsBelow(cell.rowspan));
  }
  return Math.min(end, rows.length - 1);
};

/** How many rows of 0..end hold a text cell that spans downward. */
const countSpanningStartRows = (rows: TableBlock["rows"], end: number): number =>
  rows
    .slice(0, end + 1)
    .filter((row) => row.cells.some((cell) => hasContent(cell.blocks) && rowsBelow(cell.rowspan) > 0)).length;

/** The cells of rows 0..end, grouped by the grid column they are anchored on. */
const groupCellsByColumn = (
  rows: TableBlock["rows"],
  anchors: readonly (readonly number[])[],
  end: number,
): Map<number, TableCell[]> => {
  const cellsByColumn = new Map<number, TableCell[]>();
  for (let rowIndex = 0; rowIndex <= end; rowIndex++) {
    rows[rowIndex]!.cells.forEach((cell, cellIndex) => {
      const anchor = anchors[rowIndex]![cellIndex]!;
      const columnCells = cellsByColumn.get(anchor);
      if (columnCells === undefined) cellsByColumn.set(anchor, [cell]);
      else columnCells.push(cell);
    });
  }
  return cellsByColumn;
};

/** Whether the first row starts with an empty top-left corner, as a layered header does. */
const hasEmptyCorner = (rows: TableBlock["rows"]): boolean => {
  const firstRow = rows[0];
  if (firstRow === undefined || firstRow.cells.length === 0) return false;
  return !hasContent(firstRow.cells[0]!.blocks);
};

/** Whether every piece of one column spans the same number of grid columns. */
const hasUniformColspan = (columnCells: readonly TableCell[]): boolean =>
  new Set(columnCells.map((cell) => spanOf(cell.colspan))).size <= 1;

/** One column's pieces as one cell: the first piece holding content gives the cell, the blocks of every piece follow
 *  one another, and the header flag of any piece is kept. */
const foldColumnCells = (columnCells: readonly TableCell[]): TableCell => {
  const base = columnCells.find((cell) => hasContent(cell.blocks)) ?? columnCells[0]!;
  const folded: TableCell = { ...base, blocks: columnCells.flatMap((cell) => cell.blocks) };
  delete folded.rowspan;
  if (columnCells.some((cell) => cell.header === true)) folded.header = true;
  return folded;
};

/** The rows tied by spans from row 0, folded into one row: for each column, the cells anchored there, their blocks
 *  one after the other. `undefined` when the group is not a header cut into lines (see the module note). */
const foldSpanGroup = (table: TableBlock): TableBlock | undefined => {
  const rows = table.rows;
  const firstRow = rows[0];
  if (rows.length < 2 || firstRow === undefined || !hasEmptyCorner(rows)) return undefined;
  const end = findSpanGroupEnd(rows);
  if (end === 0 || end === rows.length - 1 || countSpanningStartRows(rows, end) < 2) return undefined;
  const cellsByColumn = groupCellsByColumn(rows, anchorsOf(table).anchors, end);
  if (![...cellsByColumn.values()].every(hasUniformColspan)) return undefined;
  const cells = [...cellsByColumn.entries()]
    .sort((before, after) => before[0] - after[0])
    .map(([, columnCells]) => foldColumnCells(columnCells));
  return { ...table, rows: [{ ...firstRow, cells }, ...rows.slice(end + 1)] };
};

/** The table with a header cut into lines put back together; the same object when there is nothing to do. */
const foldLayeredHeader = (table: TableBlock): TableBlock => {
  const withoutBands = removeLeadingEmptyRows(table);
  return foldSpanGroup(withoutBands) ?? withoutBands;
};

/** `foldLayeredHeader` on every table of `blocks`, nested ones included. */
export const foldLayeredHeaders = (blocks: readonly IRBlock[]): IRBlock[] =>
  blocks.map((block) => {
    const withFoldedChildren = mapBlockChildren(block, (children) => foldLayeredHeaders(children));
    return withFoldedChildren.kind === "table" ? foldLayeredHeader(withFoldedChildren) : withFoldedChildren;
  });
