/** The cells' own copies of the page flow's line-break questions, asked at two levels: between the VISUAL lines of a
 *  cell (`./cell-text.ts`, is this line a wrap) and between its LOGICAL lines (`./pdf-cell-paragraphs.ts`, does this
 *  line continue a paragraph). One copy for both, so that the two levels never drift.
 *  NOT here: the page flow's own predicates (`paragraphs/pdf-line-breaks.ts`, copied on 10/12/2026 so that tuning
 *  paragraphs never moves a cell).
 *  Called by: `./cell-text.ts`, `./pdf-cell-paragraphs.ts`. Pure. */

import { DELIBERATE_BREAK_SPARE_EM } from "./rules";

/**
 * THE TYPOGRAPHER'S QUESTION: would the next line's first word have fitted, with spare room, between where this line
 * stops and the margin? Yes means the line was ended on purpose; no means the layout engine wrapped it. The spare is
 * `DELIBERATE_BREAK_SPARE_EM` of the line's size (a space and a tolerance), the page flow's
 * `paragraphs/pdf-line-breaks.ts#isDeliberateBreak`, value copied.
 */
export const wordWouldHaveFitted = (
  lineRight: number,
  nextFirstWordWidth: number,
  marginRight: number,
  fontSize: number,
): boolean => marginRight - lineRight - nextFirstWordWidth >= DELIBERATE_BREAK_SPARE_EM * fontSize;

/**
 * A PIECE THAT IS ONLY A NUMBER — a grade, an amount, a percentage, a count.
 *
 * The grammar is SHORT AND CLOSED, on the model of
 * `furniture/page-furniture.ts#PAGE_NUMBER_ALONE`: an optional sign, digits with
 * an optional thousands separator, an optional decimal part behind a comma OR a
 * dot, and an optional percent or currency symbol on either side. Nothing else
 * — no exotic case is invented, and there is no threshold anywhere in it.
 *
 * It is asked of BOTH pieces: a number never continues a sentence, and no
 * sentence continues into a number.
 */
// eslint-disable-next-line sonarjs/super-linear-regex -- judged safe: runs on one trimmed table-cell line
const NUMBER_ALONE = /^[-+−–]?\s*[€$£¥]?\s*\d+(?:[\s.,]\d{3})*(?:[.,]\d+)?\s*[%€$£¥]?$/u;

/** True when the piece, once trimmed, is nothing but a number. */
export const isNumberAlone = (text: string): boolean => NUMBER_ALONE.test(text.trim());

const ENDS_ON_A_FIGURE = /\d[.,]?$/u;
const OPENS_ON_A_FIGURE = /^\d/u;

/**
 * THE JOIN WOULD FABRICATE A NUMBER — the gravest defect a reader can produce. A line ending « 7, » followed by a line
 * opening « 6 » does not give a badly assembled sentence when joined: it gives `7,6`, A VALUE THAT IS NOWHERE IN THE
 * DOCUMENT. With a dot, « 7. » then « 6 » gives `7.6`. An invented FIGURE is worse than an invented word, because the
 * page looks perfectly normal and the number is false.
 *
 * Refused whenever the first piece ends on a digit — with a comma, with a dot, or with nothing at all, which would run
 * two digits together — and the second opens on a digit.
 */
export const wouldFabricateNumber = (previous: string, next: string): boolean =>
  ENDS_ON_A_FIGURE.test(previous.trimEnd()) && OPENS_ON_A_FIGURE.test(next.trimStart());
