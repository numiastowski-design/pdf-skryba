/** AN ADDRESS THE LAYOUT BROKE ACROSS TWO LINES (a web address, an e-mail address) is one token: the junction writes no
 *  space, and the address's own hyphen stays.
 *  Decides: whether two lines of a paragraph join with nothing between them because the upper one ends inside an address.
 *  NOT here: a WORD the paper cut (`./cut-word.ts`, whose hyphen may go and which never touches an address), a URL cut
 *  from one table row to the next (`tables/render/pdf-row-url-join.ts`).
 *  Called by: `paragraphs/pdf-paragraphs.ts`. Pure.
 *
 * THE DEFECT (16/12/2026, 12-orn p10, p30, p110, p112): Word breaks an address after one of its hyphens, or between two
 * characters when the address is longer than the line; we joined the two lines with a space, and published
 * « uuid=c7c7202d- 942d-47dc-… », « go-its-29- ontario-road-network », « uuid=290b fd40-0c8b-… »: an address no one can
 * follow, and two « words » the page does not hold.
 *
 * THE RULE, two readings that must agree:
 *  - the TOKEN: the upper line's last token is an address (a scheme `://`, a `www.` start, or a `@` with something on
 *    both sides; brackets and quotes before it set aside) and it either ends on a hyphen, or is the line's only token
 *    (a token is broken between two characters only when it does not fit in a line alone) and does not end on a
 *    sentence's punctuation or a closing bracket; the upper line ends on it, no blank after; the lower line starts on
 *    a character an address carries, no blank, no bracket;
 *  - the GEOMETRY: the lower line's first word, as wide as its glyphs, would not have fit after the upper line, within
 *    the segment's right margin. A break the author made (a short line) keeps its space. Without that width (no
 *    glyphs, `Line.firstWordWidth` 0) the geometry is not read, and the rule abstains.
 * No threshold: both readings are comparisons.
 * Written limit: an address alone on its line, ending on a letter, a digit or a « / », followed by a word too long to fit
 * beside it, is glued to that word: the line's end then looks like a break inside the address (not seen in the 193
 * fixture PDFs, 16/12/2026).
 * Written limit: an address ending its line on a hyphen that the author meant as the address's end, followed by a word
 * too long to fit beside it, is glued to that word. No such address was seen (an address does not end on a hyphen). */

/** The upper line: its text and its right edge. */
export interface UpperLine {
  readonly text: string;
  readonly right: number;
}

/** The lower line: its text and the width of its first word (`Line.firstWordWidth`, 0 when unknown). */
export interface LowerLine {
  readonly text: string;
  readonly firstWordWidth: number;
}

/** What may stand before an address in its token: opening brackets and quotes. */
const OPENING = /^[([{<"'«“‘]+/u;
/** An address: a scheme, a `www.` start, or a `@` between two non-blank characters. */
const ADDRESS = /^(?:[a-z][a-z0-9+.-]*:\/\/\S|www\.\S|[^\s@]+@[^\s@])/iu;
/** What closes a token: a sentence's punctuation, a closing bracket or quote. An address alone on its line that ends on
 *  one is whole (10-lpc p19, « …-scheme-overview. » then « Suppliers »). */
const CLOSING = /[.,;:!?)\]}>"'»”’]$/u;
/** A character an address carries at the start of its continuation. */
const ADDRESS_CONTINUES = /^[\p{L}\p{N}\-/._~%?#=&+@:]/u;

/** Do the two lines join with no space, the upper one ending inside an address? */
export function isAddressCutAcrossLines(upper: UpperLine, lower: LowerLine, marginRight: number): boolean {
  if (upper.text !== upper.text.trimEnd() || !ADDRESS_CONTINUES.test(lower.text)) return false;
  if (lower.firstWordWidth <= 0 || upper.right + lower.firstWordWidth <= marginRight) return false;
  const tokens = upper.text.trim().split(/\s+/u);
  const last = tokens[tokens.length - 1]!.replace(OPENING, "");
  return ADDRESS.test(last) && (last.endsWith("-") || (tokens.length === 1 && !CLOSING.test(last)));
}
