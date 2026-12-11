/** The page flow's run rules (moved here from the decoder stage on 11/12/2026, values unchanged: where a run of glyphs
 *  closes and where it gets a space is a LINE decision, so it is this module's). The decoder's run builder
 *  (`extractor/glyph-runs.ts`) holds the mechanism and receives these values as data, through the page reading's rules
 *  that the page assembly builds (`extractor/pdf-read.ts`). The cells' turned words carry their own copy
 *  (`tables/render/rules.ts#TURNED_WORD_RUN_RULES`): one decision copied, each copy naming the other.
 *  Imports nothing. */

/**
 * Starting values to calibrate. `baselineShiftEm`, `stepBackEm` and `runGapEm` are those of common PDF text
 * extractors.
 *  - `baselineShiftEm` 0.25: a baseline shift (the text rise removed) above it closes the run. Relative, not an absolute
 *    0.5 pt: that would make a same-size superscript a run of its own, which `superscript/reseat.ts` does not hang back.
 *  - `stepBackEm` 0.2 and `runGapEm` 0.6: a step back or a gap above them closes the run.
 *  - `overlapEm` 0.05: a blank starting this far or more before the end of the previous letter is drawn over it, no
 *    space; less is kerning or float noise. A blank drawn back over a ligature started 0.2 em before its end.
 *  - `wordGapEm` 0.1: the gap between two GLYPHS of a run that is a word break (below).
 *
 * THE WORD GAP. Not the gap between two FRAGMENTS of a logical line, a different decision with its own measured
 * populations and its own value (`./pdf-lines.ts#WORD_GAP_EM`); nor the letter-spacing ceiling of a cell
 * (`tables/render/cell-text.ts#TRACKING_MAX_EM`); nor the hyphen junction (`cut-words/`).
 * WHERE 0.1 COMES FROM. It is the word-break value of Poppler (`minWordBreakSpace`), which `extractor/glyph-runs.test.ts`
 * cites. Poppler is not part of this reader: that is the value's history, not a second reading that still agrees today.
 * THE TWO POPULATIONS, measured on 405 563 glyph pairs of the cell path: pairs INSIDE a word have p99 = 0.024 em and a
 * maximum of 0.446 em (figures spread one by one, which `LETTER_SPACED_TOKENS` refuses separately); pairs BETWEEN two
 * words with no blank glyph have a median of 0.345 em. So 0.1 and 0.15 both sit in the empty interval, and nothing
 * measured separates them. 0.1 is kept because moving it changes the published text of every PDF, and no measurement
 * says the other value is better.
 * IT DOES NOT EXPLAIN BROKEN WORDS such as « op erations: », which survive this threshold at 0.5 em. Their cause is a
 * blank glyph with no horizontal room (`tables/render/cell-text.ts#withoutOverdrawnBlanks`).
 */
export const PAGE_RUN_RULES = {
  baselineShiftEm: 0.25,
  stepBackEm: 0.2,
  runGapEm: 0.6,
  overlapEm: 0.05,
  wordGapEm: 0.1,
} as const;
