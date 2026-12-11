/** THE PIECES OF ONE WORD (08/12/2026). A PDF may draw a word in two pieces that touch: an annual report's caption
 *  « (en million|s de dollars canadiens) », 0.01 font size apart. Read on a column cut, the second piece's centre
 *  stood right of the cut and the word was published in two cells. Two pieces of a line closer than `GLUED_EM` are one
 *  word: each piece is given the FIRST piece of its word, whose column it takes (`reading/pdf-bands.ts#readingZones`).
 *  Tried then dropped: a text across a cut goes to the column where it starts (a header a point wider than its figures,
 *  « Concessional | concessional », went to the column on its left: about twenty headers moved on 117 documents).
 *  Decides: which pieces are one word. NOT here: the lines (`lines/pdf-lines.ts`), the columns (`./pdf-bands.ts`).
 *  In the reading module since 11/12/2026 (moved from `extractor/`): its one caller is `./pdf-bands.ts#readingZones`, so
 *  `GLUED_EM` is this module's own.
 *  PURE: no I/O, no clock, no randomness. */

import type { PositionedItem } from "../extractor/pdf-model";
import { groupItemsIntoLines } from "../lines";

/** Starting value to calibrate: measured on 117 documents (08/12/2026), among the texts that run over a table's cut,
 *  the white on their left: pieces of one word 0.01 font size (three captions), two cells 0.43 and more (headers). */
const GLUED_EM = 0.1;

/** For each inked piece that touches the inked one on its left in its line, the first piece of its word. */
export function wordHeads<T extends PositionedItem>(items: readonly T[]): Map<T, T> {
  const heads = new Map<T, T>();
  for (const line of groupItemsIntoLines(items)) {
    const sorted = [...line].sort((a, b) => a.x - b.x);
    for (let index = 1; index < sorted.length; index += 1) {
      const left = sorted[index - 1]!;
      const piece = sorted[index]!;
      // A blank piece is a space, however wide: it glues nothing (a CV's name, a space 292 pt wide, then its dates).
      const isInked = left.text.trim() !== "" && piece.text.trim() !== "";
      if (isInked && piece.x - (left.x + left.width) < GLUED_EM * piece.fontSize)
        heads.set(piece, heads.get(left) ?? left);
    }
  }
  return heads;
}
