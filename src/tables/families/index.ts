/** CASE FAMILIES OF A RULED GRID: named layouts, each born from a real document, decided BEFORE the general rules of
 *  `../render/pdf-table-render.ts` (the trajectory decided on 13/12/2026: every new case becomes a family; later, their
 *  specimens train a small embedded model).
 *  Decides: which family, if any, a grid's measured facts fall in, and what that family publishes.
 *  Also gathers those facts from what the render measured (`gridFactsOf`).
 *  NOT here: the measuring itself (column widths, content columns), and the rendering (`../render/pdf-table-render.ts`).
 *  Called by: `../render/pdf-table-render.ts#renderTableRegion`. */
import { FILL_IN_FORM } from "./fill-in-form";

/** What the reader has already measured on a ruled grid, nothing more: a family is written in these facts only. */
export interface GridFacts {
  /** Columns the grid draws (its rules), before any empty one is dropped. */
  readonly drawnColumns: number;
  readonly rows: number;
  /** Columns that carry text or an image. */
  readonly contentColumns: number;
  /** The widest column that carries nothing, as a share of the grid's width; 0 when every column carries something. */
  readonly widestEmptyColumnShare: number;
  readonly images: number;
}

/** What a family publishes: `table` keeps the grid as a table, its empty columns included (they are the blanks to fill). */
export type FamilyDecision = "table";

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

export const CASE_FAMILIES: readonly CaseFamily[] = [FILL_IN_FORM];

/** The decision of the first family whose condition holds, or `undefined`: the general rules then decide. */
export function familyDecision(facts: GridFacts): FamilyDecision | undefined {
  return CASE_FAMILIES.find((family) => family.applies(facts))?.decision;
}

/** The facts a case family is written in (`../families/index.ts#GridFacts`), from what the render already measured. */
export function gridFactsOf(
  columnWidths: readonly number[],
  contentColumns: ReadonlySet<number>,
  rows: number,
  images: number,
): GridFacts {
  const width = columnWidths.reduce((sum, columnWidth) => sum + columnWidth, 0);
  const emptyWidths = columnWidths.filter((_, col) => !contentColumns.has(col));
  return {
    drawnColumns: columnWidths.length,
    rows,
    contentColumns: columnWidths.filter((_, col) => contentColumns.has(col)).length,
    widestEmptyColumnShare: width > 0 ? Math.max(0, ...emptyWidths) / width : 0,
    images,
  };
}
