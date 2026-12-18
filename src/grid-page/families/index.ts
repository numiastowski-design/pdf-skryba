/** CASE FAMILIES OF THE GRID ROWS (the trajectory decided on 13/12/2026: every new case becomes a family; later, their
 *  specimens train a small embedded model). The general rule (`../pdf-grid-rows.ts#gridSections`) sets the pieces of a
 *  row an empty square apart side by side; a family names rows it reads WHOLE instead, as one line of one column, or
 *  rows it reads as ONE TABLE (a table family, 16/12/2026).
 *  Decides: which rows of a page a family reads whole (`wholeRowsOf`), which rows a table family reads as a table
 *  (`tableBlocksOf`).
 *  NOT here: the pieces of a row, the sections (`../pdf-grid-rows.ts`).
 *  Called by: `../pdf-grid-rows.ts#gridSections`, before it opens any section. */
import { LABEL_SPACES_VALUE } from "./label-spaces-value";
import { SIGNATURE_BLOCK } from "./signature-block";
import { TERM_TAB_DEFINITION } from "./term-tab-definition";

/** What a family measures on one row: its pieces left to right (their x extents, and how many underscores a piece
 *  written in underscores alone holds, 0 for any other), its baseline, its font size, and the estimated width of its
 *  first word; on a row opening on a label that ends on a colon, where its value starts. */
export interface GridRowFacts {
  readonly pieces: readonly { readonly left: number; readonly right: number; readonly underscores: number }[];
  readonly y: number;
  readonly size: number;
  readonly firstWordWidth: number;
  /** The row's first item ending on a colon has written items after it: the left edge of the next one. */
  readonly labelled?: { readonly valueLeft: number };
}

/** A thin horizontal rule drawn on the page (`../pdf-grid-rules.ts`): its height and its x extent. */
export interface GridRule {
  readonly y: number;
  readonly left: number;
  readonly right: number;
}

/** What a family reads: the page's rows top first, the grid's square, the right edge of the page's text (absent
 *  when unknown: a family that needs it abstains), and the thin horizontal rules drawn on the page. */
export interface GridFacts {
  readonly rows: readonly GridRowFacts[];
  readonly square: number;
  readonly textRight: number | undefined;
  readonly rules: readonly GridRule[];
}

/** A page where the family was seen, and the owner's verdict on it. */
export interface GridFamilySpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** Paragraphs the page must carry whole, by their text (spaces folded), with no alignment, outside any `columns`. */
  readonly paragraphs: readonly string[];
  readonly date: string;
  readonly why: string;
}

export interface GridFamily {
  readonly name: string;
  /** The indices, in `facts.rows`, of the rows this family reads whole. */
  readonly wholeRows: (facts: GridFacts) => ReadonlySet<number>;
  readonly specimens: readonly GridFamilySpecimen[];
}

export const GRID_FAMILIES: readonly GridFamily[] = [TERM_TAB_DEFINITION, LABEL_SPACES_VALUE];

/** The rows some family reads whole. */
export const wholeRowsOf = (facts: GridFacts): ReadonlySet<number> =>
  new Set(GRID_FAMILIES.flatMap((family) => [...family.wholeRows(facts)]));

/** Rows a table family reads as one table: its first and last row (indices in `GridFacts.rows`), the row each later
 *  table row opens on, and the left edge of each column but the first (a piece starting there, or right of it, is in
 *  that column). */
export interface GridTableBlock {
  readonly first: number;
  readonly last: number;
  /** The rows that open a table row after the first, ascending, inside `first` to `last`. */
  readonly rowStarts: readonly number[];
  /** The left edges of the columns after the first, ascending. */
  readonly columnStarts: readonly number[];
  /** The rows inside the block that are drawing, not text (a signature line typed in underscores): not published. */
  readonly ruleRows: readonly number[];
}

/** A page where a table family was seen: the tables it must publish, as rows of cells of paragraph texts. */
export interface GridTableSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** Per table, per row, per cell, its paragraphs' texts (spaces folded). */
  readonly tables: readonly (readonly (readonly (readonly string[])[])[])[];
  readonly date: string;
  readonly why: string;
}

export interface GridTableFamily {
  readonly name: string;
  readonly tables: (facts: GridFacts) => readonly GridTableBlock[];
  readonly specimens: readonly GridTableSpecimen[];
}

export const GRID_TABLE_FAMILIES: readonly GridTableFamily[] = [SIGNATURE_BLOCK];

/** The tables the table families read, top first; a block that shares a row with one before it is dropped. */
export function tableBlocksOf(facts: GridFacts): GridTableBlock[] {
  const blocks = GRID_TABLE_FAMILIES.flatMap((family) => family.tables(facts)).sort((a, b) => a.first - b.first);
  const kept: GridTableBlock[] = [];
  for (const block of blocks) if (kept.every((other) => other.last < block.first)) kept.push(block);
  return kept;
}
