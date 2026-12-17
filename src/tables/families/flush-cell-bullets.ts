/** FAMILY « FLUSH CELL BULLETS »: a bulleted list in a table cell set with NO hanging indent: the bullet stands at the
 *  cell's own text margin, and an item's wrapped lines go back under the bullet, not under the item's text. The cell
 *  list's general rule wants them at the item-text x (`../render/cell-list-leads.ts`), so the cell abstained and the
 *  bullets stayed in the text. 10-lpc p26 (17/12/2026): the A02 cell, « As a minimum your response should include: » then
 *  two « • » items, the first wrapped over four lines, every line at x 263.6, the bullet too; a blank line, then
 *  « In detail, please specify… » at 263.6.
 *  Condition, in measured facts (two readings that must agree):
 *   1. every wrapped line of the item is back at its bullet's x (the lead reading, within `SAME_LINE_PT`);
 *   2. the cell holds prose OUTSIDE the list whose left edge is at that same x: the bullet sits at the cell's margin.
 *  Without (2), a line back under a bullet is as likely a paragraph the reader joined to the item: the cell abstains, as
 *  the page flow does (`lists/bullet-runs.ts`, wrapped lines never back at the marker x).
 *  No threshold of its own: the x tolerance is the tables' `SAME_LINE_PT`.
 *  Decision: the items are list items; a line back at the bullet's x after a BLANK line closes the list (prose).
 *  Decides: the condition of this family. NOT here: where it applies (`../render/pdf-cell-lists.ts`).
 *  Called by: `../render/pdf-cell-lists.ts`. */
import { SAME_LINE_PT } from "../rules";

export interface FlushCellBulletsFacts {
  /** The bullets' x. */
  readonly markerLeft: number;
  /** The left edge of every non-empty line of the cell that is not in a list. */
  readonly proseLefts: readonly number[];
}

export interface CellListSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The first words of an item the family makes. */
  readonly item: string;
  readonly date: string;
  readonly why: string;
}

export const FLUSH_CELL_BULLETS = {
  name: "flush cell bullets",
  applies: ({ markerLeft, proseLefts }: FlushCellBulletsFacts): boolean =>
    proseLefts.some((left) => Math.abs(left - markerLeft) <= SAME_LINE_PT),
  specimens: [
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 26,
      item: "A detailed description of the methods",
      date: "2026-12-17",
      why: "the owner's review of the 25 documents: the A02 cell's two « • » items kept as characters",
    },
  ] as readonly CellListSpecimen[],
} as const;
