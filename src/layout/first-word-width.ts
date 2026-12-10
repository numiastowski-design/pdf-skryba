/** The exact advance of a line's first word, the one rule shared by the page reader and the table cells.
 *  Decides: where a line's first word ends (the next blank) and that leading blanks are skipped.
 *  Not here: what the width is compared with, on the page (`paragraphs/pdf-line-breaks.ts`) or in a cell
 *  (`tables/render/cell-text.ts`).
 *  Called by: `paragraphs/pdf-line-breaks.ts#createFirstWordWidthReader` and the cell reader. */

/** THE EXACT ADVANCE OF A LINE'S FIRST WORD: the sum of its glyph widths up to the next blank, leading blanks skipped.
 *  Glyphs come in reading order. */
export const measureFirstWordWidth = (line: readonly { text: string; width: number }[]): number => {
  let width = 0;
  for (const glyph of line) {
    const isBlank = glyph.text.trim().length === 0;
    if (isBlank && width === 0) continue;
    if (isBlank) break;
    width += glyph.width;
  }
  return width;
};
