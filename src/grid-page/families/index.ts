/** CASE FAMILIES OF THE GRID ROWS (the trajectory decided on 13/12/2026: every new case becomes a family; later, their
 *  specimens train a small embedded model). The general rule (`../pdf-grid-rows.ts#gridSections`) sets the pieces of a
 *  row an empty square apart side by side; a family names rows it reads WHOLE instead, as one line of one column.
 *  Decides: which rows of a page a family reads whole (`wholeRowsOf`).
 *  NOT here: the pieces of a row, the sections (`../pdf-grid-rows.ts`).
 *  Called by: `../pdf-grid-rows.ts#gridSections`, before it opens any section. */
import { TERM_TAB_DEFINITION } from "./term-tab-definition";

/** What a family measures on one row: its pieces left to right (their x extents), its baseline, its font size, and the
 *  estimated width of its first word. */
export interface GridRowFacts {
  readonly pieces: readonly { readonly left: number; readonly right: number }[];
  readonly y: number;
  readonly size: number;
  readonly firstWordWidth: number;
}

/** What a family reads: the page's rows top first, the grid's square, and the right edge of the page's text (absent
 *  when unknown: a family that needs it abstains). */
export interface GridFacts {
  readonly rows: readonly GridRowFacts[];
  readonly square: number;
  readonly textRight: number | undefined;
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

export const GRID_FAMILIES: readonly GridFamily[] = [TERM_TAB_DEFINITION];

/** The rows some family reads whole. */
export const wholeRowsOf = (facts: GridFacts): ReadonlySet<number> =>
  new Set(GRID_FAMILIES.flatMap((family) => [...family.wholeRows(facts)]));
