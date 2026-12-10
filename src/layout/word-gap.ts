/**
 * The threshold, in em of the font size, that says whether the gap between two GLYPHS is a word break. It is applied
 * at the same granularity by its two users: glyph to glyph in the page flow (`extractor/glyph-runs.ts`) and inside a
 * table cell (`tables/render/cell-text.ts`).
 *
 * Not here: the gap between two FRAGMENTS of a logical line, a different decision with its own measured populations
 * and its own value (`extractor/pdf-lines.ts`); the gap that closes a run altogether (`RUN_GAP_EM`); the
 * letter-spacing ceiling of a cell (`tables/render/cell-text.ts#TRACKING_MAX_EM`); the hyphen junction (`./cut-word.ts`).
 *
 * WHY ONE PLACE. The value was once written twice at this granularity, one copy taken by hand from the other. Two
 * copies of one decision drift. The fragment-level value of `extractor/pdf-lines.ts` is not a third copy: it answers
 * another question.
 *
 * WHERE 0.1 COMES FROM. It is the word-break value of Poppler, which `extractor/glyph-runs.test.ts` cites. Poppler is
 * not part of this reader: that is the value's history, not a second reading that still agrees today. The test builds
 * a case around the value; it does not show that 0.1 beats 0.15.
 *
 * THE TWO POPULATIONS, measured on 405 563 glyph pairs of the cell path: pairs INSIDE a word have p99 = 0.024 em and a
 * maximum of 0.446 em (figures spread one by one, which `LETTER_SPACED_TOKENS` refuses separately); pairs BETWEEN two
 * words with no blank glyph have a median of 0.345 em. So 0.1 and 0.15 both sit in the empty interval, and nothing
 * measured separates them. 0.1 is kept because moving it changes the published text of every PDF, and no measurement
 * says the other value is better.
 *
 * IT DOES NOT EXPLAIN BROKEN WORDS such as « op erations: », which survive this threshold at 0.5 em. Their cause is a
 * blank glyph with no horizontal room (`tables/render/cell-text.ts#withoutOverdrawnBlanks`).
 */
export const WORD_GAP_EM = 0.1;
