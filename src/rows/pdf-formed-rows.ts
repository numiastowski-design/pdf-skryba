/** A RENDERED ROW OF A ZONE WITHOUT RULES IN THE FORM OF ITS ZONE (owner's decision of 09/12/2026): no table survives in
 *  a zone that has a form. Every table of the row takes it; the other blocks (a title over the table, a picture) stay
 *  where they are. A table with more cells a row than the zone has columns (numbered items, blocks set beside the
 *  columns) stays a table: we abstain.
 *  Decides: how a rendered row takes the form of its zone. NOT here: the form (`./pdf-row-forms.ts`), the rows of a group
 *  (`./pdf-row-zones.ts#mergeRowTables`). */
import type { IRBlock } from "doc-ir";
import type { IRTable } from "doc-ir/internal";

import type { RowForm } from "../model/zones";

/** A table in a form: paragraphs, the blocks of its first column, then of the next (left, then right); layouts, one
 *  section per row, a column per cell. A row of empty cells gives nothing. */
function formedTable(table: IRTable, form: RowForm): IRBlock[] {
  const rows = table.rows.filter((row) => row.cells.some((cell) => cell.blocks.length > 0));
  if (form === "layouts")
    return rows.map((row) => ({ kind: "columns", cells: row.cells.map((cell) => [...cell.blocks]) }));
  const width = rows.reduce((most, row) => Math.max(most, row.cells.length), 0);
  return Array.from({ length: width }, (_, column) => rows.flatMap((row) => row.cells[column]?.blocks ?? [])).flat();
}

/** A rendered row in the form of its zone of `width` columns. */
export function formedRow(row: readonly IRBlock[], form: RowForm, width: number): IRBlock[] {
  return row.flatMap((block) =>
    block.kind !== "table" || block.rows.some((tableRow) => tableRow.cells.length > width)
      ? [block]
      : formedTable(block, form),
  );
}
