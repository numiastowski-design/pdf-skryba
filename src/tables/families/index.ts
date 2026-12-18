/** CASE FAMILIES OF A GRID: named layouts, each born from a real document (the trajectory decided on 13/12/2026: every
 *  new case becomes a family; later, their specimens train a small embedded model). Two kinds:
 *   - families of a RULED grid, decided BEFORE the general rules of `../render/pdf-table-render.ts`;
 *   - families of a BORDERLESS grid (the alignment path), which REFUSE the grid before it is built: the page is then
 *     read as prose, as if no grid had been found.
 *  Decides: which family, if any, a grid's measured facts fall in, and what that family publishes.
 *  Also gathers the ruled grid's facts from what the detector (the rules) and the render (the cells) measured
 *  (`gridFactsOf`), counting the text lines of each row.
 *  NOT here: the measuring itself (column widths, content columns, the cells' texts, the rules:
 *  `../detect/row-ruling.ts`), and the rendering (`../render/pdf-table-render.ts`).
 *  Called by: `../render/pdf-table-render.ts#renderTableRegion`, `../detect/pdf-table-detector.ts`. */
import { FILL_IN_FORM, fieldColumnsOf, fieldsOf, type BuiltCell } from "./fill-in-form";
import { EMPTY_LEADING_COLUMNS } from "./empty-leading-columns";
import { HANGING_INDENT_LIST } from "./hanging-indent-list";
import { RULED_LIST } from "./ruled-list";
import { OUTLINED_BLOCK } from "./outlined-block";
import { TITLED_BLOCK } from "./titled-block";
import { NO_FILL, type HeaderFacts } from "../detect/header-row";
import type { RowRuling } from "../detect/row-ruling";
import { groupFragmentsIntoVisualLines } from "../detect/fragment-cells";
import type { Fragment } from "doc-ir/internal";

export type { BuiltCell, RowRuling };
export { fieldColumnsOf, formHeaderRows } from "./fill-in-form";

/** What the reader has already measured on a ruled grid, nothing more: a family is written in these facts only. */
export interface GridFacts {
  /** Columns the grid draws (its rules), before any empty one is dropped. */
  readonly drawnColumns: number;
  readonly rows: number;
  /** Columns that carry text or an image. */
  readonly contentColumns: number;
  /** The columns of the blank FIELDS (`./fill-in-form.ts#fieldColumnsOf`), together, as a share of the grid's width; 0
   *  with none. */
  readonly blankFieldShare: number;
  /** The blank cells that follow a filled one in their row, banners left out (`./fill-in-form.ts#fieldsOf`). */
  readonly fields: number;
  readonly images: number;
  /** Row boundaries a thin rule crosses from side to side (`../detect/row-ruling.ts`); 0 for a grid read without rules. */
  readonly ruledBoundaries: number;
  /** Rows drawn as one closed box as wide as the grid; 0 for a grid read without rules. */
  readonly closedRows: number;
  readonly rowsWithText: number;
  /** The most text lines one row holds. */
  readonly mostLinesInARow: number;
  /** The grid is one box drawn around its rows, no rule inside (`../detect/row-ruling.ts#RowRuling`); false without rules. */
  readonly outlined: boolean;
  /** The text lines of the whole grid, row by row. */
  readonly textLines: number;
  /** A colour fills the first row and none fills a row below (`../detect/header-row.ts`); false without fills read. */
  readonly titleRowFilled: boolean;
}

/** What a family publishes: `table` keeps the grid as a table, its empty columns included (they are the blanks to fill);
 *  `framed` reads the grid as ONE cell and publishes it as a one-cell table marked `framed` (`./outlined-block.ts`). */
export type FamilyDecision = "table" | "framed";

/** A page where the family was seen, and what it must publish there: the table whose first column reads `firstColumn`. */
export interface FamilySpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The text of the first cell of each row, top down: it names the table on its page and gives its row count. */
  readonly firstColumn: readonly string[];
  readonly columns: number;
  readonly date: string;
  readonly why: string;
}

export interface CaseFamily {
  readonly name: string;
  readonly applies: (facts: GridFacts) => boolean;
  readonly decision: FamilyDecision;
  readonly specimens: readonly FamilySpecimen[];
}

export const CASE_FAMILIES: readonly CaseFamily[] = [
  FILL_IN_FORM,
  RULED_LIST,
  EMPTY_LEADING_COLUMNS,
  OUTLINED_BLOCK,
  TITLED_BLOCK,
];

/** The decision of the first family whose condition holds, or `undefined`: the general rules then decide. */
export function familyDecision(facts: GridFacts): FamilyDecision | undefined {
  return CASE_FAMILIES.find((family) => family.applies(facts))?.decision;
}

const isOnlyFirstFilled = (fills: HeaderFacts["fills"]): boolean =>
  fills.length > 1 && fills[0] !== NO_FILL && fills.slice(1).every((fill) => fill === NO_FILL);

/** The facts a case family is written in (`../families/index.ts#GridFacts`), from what the render already measured. */
export function gridFactsOf(
  columnWidths: readonly number[],
  contentColumns: ReadonlySet<number>,
  /** The glyphs of each cell, row by row, top down. */
  cells: readonly (readonly (readonly Fragment[])[])[],
  images: number,
  ruling: RowRuling | undefined,
  /** The cells as the render built them, merges applied, row by row. */
  built: readonly (readonly BuiltCell[])[],
  header?: HeaderFacts,
): GridFacts {
  const linesPerRow = cells.map(
    (row) => groupFragmentsIntoVisualLines(row.flat().filter((glyph) => glyph.text.trim().length > 0)).length,
  );
  const width = columnWidths.reduce((sum, columnWidth) => sum + columnWidth, 0);
  const fieldColumns = fieldColumnsOf(columnWidths, contentColumns, built);
  return {
    drawnColumns: columnWidths.length,
    rows: linesPerRow.length,
    contentColumns: columnWidths.filter((_, col) => contentColumns.has(col)).length,
    blankFieldShare: width > 0 ? [...fieldColumns].reduce((sum, col) => sum + columnWidths[col]!, 0) / width : 0,
    fields: fieldsOf(fieldColumns, contentColumns, built),
    images,
    ruledBoundaries: ruling?.ruledBoundaries ?? 0,
    closedRows: ruling?.closedRows ?? 0,
    rowsWithText: linesPerRow.filter((lines) => lines > 0).length,
    mostLinesInARow: Math.max(0, ...linesPerRow),
    outlined: ruling?.outlined ?? false,
    textLines: linesPerRow.reduce((sum, lines) => sum + lines, 0),
    titleRowFilled: header !== undefined && isOnlyFirstFilled(header.fills),
  };
}

/** What the detector has read of a borderless grid it is about to build: the text of each cell, row by row, top down,
 *  spaces trimmed (« » for an empty cell). */
export interface AlignedGridFacts {
  readonly cellTexts: readonly (readonly string[])[];
}

/** A page where a borderless family was seen: the page publishes no table, and a list of `items` items. */
export interface AlignedGridSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  readonly items: number;
  readonly date: string;
  readonly why: string;
}

/** A family that REFUSES a borderless grid: its text is read as prose. */
export interface AlignedGridFamily {
  readonly name: string;
  readonly refuses: (facts: AlignedGridFacts) => boolean;
  readonly specimens: readonly AlignedGridSpecimen[];
}

export const ALIGNED_GRID_FAMILIES: readonly AlignedGridFamily[] = [HANGING_INDENT_LIST];

/** The first borderless family that refuses this grid, or `undefined`: the grid is then built. */
export function refusingAlignedFamily(facts: AlignedGridFacts): AlignedGridFamily | undefined {
  return ALIGNED_GRID_FAMILIES.find((family) => family.refuses(facts));
}
