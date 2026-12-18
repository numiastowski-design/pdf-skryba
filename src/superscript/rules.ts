/** The rules of the raised and lowered runs: every threshold the superscript / subscript reading decides with. Their
 *  values are those of `layout/superscript.ts` before the module (10/12/2026); the table cells keep their OWN copies
 *  (`tables/render/rules.ts`), so the page flow and the cells may now be tuned apart.
 *  Imports nothing. */

/**
 * A SUPERSCRIPT BELONGS TO ITS LINE.
 *
 * A superscript sits on its own baseline, a third of a body above the line it belongs to, further than
 * `SAME_LINE_TOLERANCE`, so it would become a line of its own, published somewhere else. Measured without this rule:
 * « Release: 18 » + « September 2020 » on one line and « th » as the paragraph ABOVE it; the same shape for
 * « 81 saison », « 3 Tuesday of May », « XXI siècle ». Worse, a raised « es » landed within 0.45 pt of an unrelated
 * line of the left column and was published as « Pour tester l'alarme es »: one character torn off its word, and a
 * word nobody can search.
 *
 * TWO READINGS, AND BOTH SEPARATE ON THEIR OWN. Every item of every French or English corpus PDF that sits above the
 * line below it, inside that line's horizontal span (225 items):
 *  - superscripts (6 items, 5 documents): size 0.630–0.727 of the host line's, baseline raised 0.272–0.370 of it;
 *  - everything else (219): size 0.909 of the host's and above, raised 0.500 and above.
 * Empty intervals: 0.727–0.909 on the size, 0.370–0.500 on the rise. Starting values to calibrate, both required: two
 * independent readings must agree.
 *
 * A LENGTH CAP WAS NOT WRITTEN, although all six are one or two characters: there is no second population for it
 * here, and the size alone already sorts the 225. `item.x > left` is not a threshold but the definition: a superscript
 * FOLLOWS something on its line, and this also keeps the host line's `y`, read from its leftmost item.
 *
 * WHAT ELSE MOVES, measured on the whole French and English corpus: five documents, six places, nothing else. Two of
 * the six also close a cut the lost character was making: a page becomes one paragraph instead of three, and a line
 * becomes the heading it is drawn as. The sixth pays for it: a left-column sentence and a right-column line are then
 * consecutive lines and join into one paragraph, because the raised « e » no longer sits between them. That page is a
 * known two-column interleaving; no letter is lost.
 *
 * THE MARK: in the page flow the raised item is a `sup` inline (`lines/pdf-lines.ts#isRaisedCall`),
 * « 18<sup>th</sup> », so that « Money2. » reads « Money 2. » for a search. In a table cell the text keeps the call on
 * the baseline, « 18th », and `CellLine.raised` tells the renderer which glyphs are calls.
 */
export const SUPERSCRIPT_MAX_SIZE_RATIO = 0.8;
export const SUPERSCRIPT_MAX_RISE_EM = 0.6;
/** A raised item is a superscript from this rise (× the host's size). Starting value to calibrate: the six measured superscripts rise 0.272 to 0.370; an item that rises less shares the line's baseline (`SAME_LINE_TOLERANCE`, 1 pt). */
export const SUPERSCRIPT_MIN_RISE_EM = 0.2;
/** THE OTHER SIDE: a note NUMBER opens its note at the foot of a column, a small raised digit that ENDS just before the
 *  line's left edge. Measured on 25 numbers of one document: the white between the number's right edge and its note is
 *  0.13 to 0.16 em of the note's size. Such a number is reseated onto the line it opens, in every flow: it is then the
 *  line's first item, so `isRaisedCall` does not mark it `sup`, and the page reads « 1 The Commission notes… ». The
 *  nearest foreign raised item before a line's start is the previous column's end, a gutter away
 *  (`columns/gutter.ts#MIN_GUTTER_PT`, 8 pt: 0.9 em at a 9 pt body, 1.1 em at 7 pt). THE TWO POPULATIONS THE VALUE SITS
 *  BETWEEN: the 25 measured note numbers, 0.13 to 0.16 em; and the guard of `pdf-superscript.fixtures.test.ts`, a raised
 *  smaller letter 0.30 em before a line that « follows nothing » and stays alone (synthetic; a first value of 0.3 took
 *  it, and the test said so). Starting value to calibrate. */
export const LEADING_CALL_GAP_EM = 0.2;

/** AN ORDINAL SUFFIX FOLLOWS ITS NUMBER past the line's end (011-sustainable-warmth-mou-draft p42, 12/12/2026): « 10 »
 *  ends a line and its raised « th » starts just after it, outside the line's span, where the page flow reseats nothing
 *  (`./reseat.ts`, the trailing reach is the cells'). Two readings: the item is a suffix of this list, and the line ends
 *  with a digit right before it. A tight grid's next value, the case the trailing reach was refused for, is a number,
 *  never a suffix. THE TWO POPULATIONS: the measured suffix starts 0.009 em past « 10 »; the nearest foreign item past a
 *  line's end is the next column, a gutter away (`columns/gutter.ts#MIN_GUTTER_PT`, 8 pt: 0.9 em at a 9 pt body).
 *  Starting value to calibrate. */
export const ORDINAL_TOUCH_EM = 0.1;
/** English, French and Spanish ordinal suffixes, as they are set raised. */
export const ORDINAL_SUFFIX = /^(?:st|nd|rd|th|e|er|re|ère|ème|nde?|es|o|a|os|as)$/u;

/**
 * A SUBSCRIPT BELONGS TO ITS LINE TOO: the mirror of the rule above.
 *
 * On a page of a two-column table, the « 2 » of « CO2 », « N2 », « H2O » is a run at 6.96 pt on a body of 11.04 pt,
 * its baseline 1.6 pt BELOW the line's, more than `SAME_LINE_TOLERANCE` (1 pt), so it would become a line of its own,
 * published elsewhere (« composée de N, CO et HO … 222 »): letters torn off their formula, a word nobody can find.
 *
 * TWO READINGS, measured as for the superscripts: every non-blank item of every French or English corpus PDF (8 774
 * items) that sits BELOW the line above it, inside that line's horizontal span, after the baseline grouping:
 *  - subscripts (22 items, ONE document, four pages): size 0.630 of the host line's, baseline lowered 0.141 of it (the
 *    « 2 » of CO2, N2, H2O, and a « 3 », two « 4 »);
 *  - everything else (8 752): lowered 0.192 em and more. Between 0.192 and 0.2: sizes 0.909 and 1.000 (table values).
 *    Past 0.2: small items too, 0.651 at 0.229–0.265 (table footnote calls « 3 » and « (1) »), 0.830 at 0.240 (a
 *    banner), then 0.389 and more.
 * Empty intervals: 0.141–0.192 on the drop; 0.630–0.909 on the size among the items lowered 0.2 em or less. The size
 * alone does not separate (the small items above are 0.23–0.27 em lower): the drop does, so both are required.
 * Starting values to calibrate; ONE document is a thin population, to reopen the day another one shows another depth.
 *
 * `item.x > left` and `item.x < right + trailingGapEm * hostSize` as for the superscript: a subscript FOLLOWS something
 * of its line. A subscript at the start of its line is not moved (nothing to hang it on).
 *
 * WHAT ELSE MOVES, measured on the published text of the whole French and English corpus before and after: the four
 * pages of that document, nothing else. A blank run is never moved: without that guard a space glyph joined the
 * heading above and added a trailing space.
 *
 * THE MARK: a lowered run that touches the character before it is a `sub` inline since 18/12/2026 (`./lowered.ts`).
 */
export const SUBSCRIPT_MAX_SIZE_RATIO = 0.8;
export const SUBSCRIPT_MAX_DROP_EM = 0.2;
/** A run is an index from this drop. Starting value to calibrate, between a small run on its line's baseline (0) and the
 *  measured indices (0.141). */
export const SUBSCRIPT_MIN_DROP_EM = 0.08;
/** An index starts where the character before it ends, within this many em either way. Starting value to calibrate: a
 *  word space is 0.2 em and more. */
export const SUBSCRIPT_TOUCH_EM = 0.12;
