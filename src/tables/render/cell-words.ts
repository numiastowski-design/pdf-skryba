/**
 * Where a cell's visual line gets its spaces: the glyphs of one line joined, with a space at every word gap the PDF left
 * without a space glyph. Decides the word gap, the tracked line, the letter-spaced run, the tracked word and the blank
 * drawn over a letter.
 * Not here: grouping glyphs into visual lines and joining lines (`./cell-text.ts`, its only caller), nor the page flow's
 * word gap (`lines/rules.ts#PAGE_RUN_RULES`, a copy of the same 0.1 em: `./rules.ts#WORD_GAP_EM`).
 * Split out of `./cell-text.ts` on 12/12/2026: one role, the spaces of a line.
 */

import type { Fragment } from "doc-ir/internal";
import { findTrackedWordGaps, type TrackedWordRules } from "../../layout";
import { WORD_GAP_EM } from "./rules";

/** A run of this many one-glyph tokens in a row (« L I V R E T », « 2 8 5 6 ») is a letter-spaced word or spread figures: its gaps are
 *  not word gaps. Two stay possible (« of a new » is two words around the one-letter « a »).
 *
 *  STARTING VALUE TO CALIBRATE. Measured: a letter-spaced title (every one of 21 gaps) and spread figures (20 gaps) are
 *  runs of 6 to 12 one-glyph tokens; running English text has one-letter words (« a », « I ») isolated, 2 in a row at
 *  most (« a b » in prose is rare). Few documents: the gap between 2 and 6 is wide on paper only. */
const LETTER_SPACED_TOKENS = 3;

/** A line on which more than this share of the ink-to-ink pairs gap over `TRACKED_GAP_EM` is TRACKED (letter-spaced): its gaps are the
 *  letters', not the words', and only its real space glyphs separate words.
 *
 *  STARTING VALUE TO CALIBRATE. Measured: a letter-spaced title gaps after EVERY letter (share 1.0); running justified
 *  text gaps once per word, a minority of its pairs (pinned by the « the same » test). Half sits between the two. */
const TRACKED_LINE_SHARE = 0.5;

/** The gap, in em, over which a pair counts toward a tracked line: lower than the word gap, so that tracking close to it (0.08 to
 *  0.13 em, mixed by kerning) still reads as tracking. Not a word gap: it decides the LINE, never a cut.
 *
 *  STARTING VALUE TO CALIBRATE. Glyph pairs inside a word: p99 = 0.024 em (405 563 pairs); half the word gap, 0.05 em,
 *  is over that and under the lowest tracking measured (0.12 em in a constructed case). Known limit: tracking that
 *  kerning pulls under 0.05 em on most pairs is read as ordinary text and cut where it passes 0.1 em. */
const TRACKED_GAP_EM = WORD_GAP_EM / 2;

/** A line needs at least this many ink pairs before it can be called tracked: « A » « B » 0.3 em apart, « Q 3 », « 5 % » are cells
 *  of two glyphs, not tracked lines, and their gap is kept.
 *
 *  STARTING VALUE TO CALIBRATE. Tracked lines measured: « LIVRET » (5 pairs), spread figures (3 to 5 pairs, also guarded
 *  by `LETTER_SPACED_TOKENS`). WRITTEN BIAS: on a long line of one- and two-letter words with no space glyph
 *  (« a b c is it on ») every pair is gapped or tight at random, the line reads as tracked and its words are glued. No
 *  discriminant separates it from tracking at glyph level; this abstains from cutting (pinned by a test). */
const TRACKED_MIN_PAIRS = 5;

/** A gap of this many em or more is never tracking.
 *
 *  STARTING VALUE TO CALIBRATE. Measured tracking: 0.257 em; figures spread one by one: 0.446 em. One em is over both,
 *  and under the gap between two cell columns merged into one cell (several em). */
const TRACKING_MAX_EM = 1;

/** A blank starting this many em or more before the end of the previous letter is drawn OVER it: no space. The same value and reading as
 *  the page flow (`extractor/glyph-runs.ts`, `OVERLAP_EM`).
 *
 *  STARTING VALUE TO CALIBRATE. Measured: Word draws a blank glyph 4.1 pt (0.41 em) INSIDE the initial « D » of
 *  « DataType » (a small-capital word), and the cell read « D ataType » (« P age » likewise); the letters themselves
 *  touch (gap -0.003 em). */
const OVERLAP_EM = 0.05;

const COMBINING_MARK = /^\p{M}/u;

/** The line without the blank glyphs that have NO HORIZONTAL ROOM: drawn over the letter before them, or over the letter after
 *  them. Both sides, same `OVERLAP_EM` tolerance.
 *
 *  WHY THE FORWARD SIDE. Looking only BACKWARD published « op erations: », « o perations: » and « op e ration s: »: the
 *  same phrase broken at four different places in four cells of one column, where a reference reader reads
 *  « operations: » whole four times. Measured at the glyph: « p » ends at x = 242.2, the blank starts at 242.2 (so it
 *  does not overlap « p » and was kept), and the « e » starts at 242.2 TOO: the blank is drawn over the letter that
 *  FOLLOWS it. Every gap of that line is between −0.008 and 0.014 em, so no word-gap threshold is involved, and 0.5 em
 *  does not heal it.
 *  WHAT IT CANNOT DROP: a real space, whose next letter starts at or after the blank's own end. The condition is an
 *  OVERLAP, never a narrow gap. */
const withoutOverdrawnBlanks = (line: readonly Fragment[]): readonly Fragment[] => {
  /** The next ink glyph after each index, read once, backwards, so that the filter stays linear. */
  const nextInkAfter: (Fragment | undefined)[] = Array.from({ length: line.length });
  let nextInk: Fragment | undefined;
  for (let i = line.length - 1; i >= 0; i--) {
    nextInkAfter[i] = nextInk;
    const glyph = line[i]!;
    if (glyph.text.trim().length > 0 && glyph.width > 0) nextInk = glyph;
  }
  let lastInk: Fragment | undefined;
  return line.filter((glyph, i) => {
    if (glyph.text.trim().length > 0) {
      if (glyph.width > 0) lastInk = glyph;
      return true;
    }
    const isOverPrevious =
      lastInk !== undefined && lastInk.height > 0 && glyph.x < lastInk.x + lastInk.width - OVERLAP_EM * lastInk.height;
    const nextGlyph = nextInkAfter[i];
    const isOverNext =
      nextGlyph !== undefined &&
      nextGlyph.height > 0 &&
      glyph.x + glyph.width > nextGlyph.x + OVERLAP_EM * nextGlyph.height;
    return !isOverPrevious && !isOverNext;
  });
};

/** The text of a visual line: its glyphs joined, with a space at every word gap the PDF left without a space glyph.
 *  Never on a tracked line (`TRACKED_LINE_SHARE`), never inside a run of `LETTER_SPACED_TOKENS` one-glyph tokens, never beside a
 *  combining mark, a glyph with no advance or a size that is not positive. A gap of `TRACKING_MAX_EM` or more is always cut. */
export const joinGlyphs = (drawn: readonly Fragment[]): string => {
  const line = withoutOverdrawnBlanks(drawn);
  const isInkGlyph = line.map(
    (glyph) => glyph.text.trim().length > 0 && glyph.width > 0 && !COMBINING_MARK.test(glyph.text),
  );
  /** The gap after glyph `i`, in em; NaN when there is no decision to take (no pair, or no positive size). */
  const gaps = line.map((glyph, i) => {
    const nextGlyph = line[i + 1];
    if (nextGlyph === undefined || !isInkGlyph[i] || !isInkGlyph[i + 1]) return Number.NaN;
    const emSize = Math.max(glyph.height, nextGlyph.height);
    return emSize > 0 ? (nextGlyph.x - (glyph.x + glyph.width)) / emSize : Number.NaN;
  });
  const isWideGap = gaps.map((gap) => gap >= TRACKING_MAX_EM);
  const pairCount = gaps.filter((gap) => !Number.isNaN(gap)).length;
  const isTracked =
    pairCount >= TRACKED_MIN_PAIRS &&
    gaps.filter((gap, i) => gap > TRACKED_GAP_EM && !isWideGap[i]).length > TRACKED_LINE_SHARE * pairCount;
  const isCut = gaps.map((gap, i) => (isTracked ? isWideGap[i]! : gap > WORD_GAP_EM));
  cancelLetterSpacedCuts(isCut, isWideGap);
  if (!isTracked) cancelTrackedWordCuts(isCut, gaps);
  return line.map((glyph, i) => (isCut[i] === true ? `${glyph.text} ` : glyph.text)).join("");
};

/** Cancels the cuts INSIDE every run of `LETTER_SPACED_TOKENS` or more one-glyph tokens (letter-spaced text), a wide
 *  gap excepted. A token is the glyphs between two cuts; the last glyph always closes one. */
function cancelLetterSpacedCuts(isCut: boolean[], isWideGap: readonly boolean[]): void {
  let tokenStart = 0;
  const tokens: [number, number][] = [];
  isCut.forEach((cut, i) => {
    if (cut || i === isCut.length - 1) {
      tokens.push([tokenStart, i]);
      tokenStart = i + 1;
    }
  });
  for (let tokenIndex = 0; tokenIndex < tokens.length;) {
    let end = tokenIndex;
    while (end < tokens.length && tokens[end]![0] === tokens[end]![1]) end++;
    if (end - tokenIndex >= LETTER_SPACED_TOKENS)
      for (let k = tokenIndex; k < end - 1; k++) if (!isWideGap[tokens[k]![1]]) isCut[tokens[k]![1]] = false;
    tokenIndex = Math.max(end, tokenIndex + 1);
  }
}

/**
 * A TRACKED WORD inside an untracked line (`layout/tracked-words.ts`, the selection): its gaps are its letters'. This
 * family's values: at least `minGaps` gaps, each over `TRACKED_GAP_EM` and under `TRACKING_MAX_EM`, within
 * `TRACKED_GAP_EM` of one another, bounded by gaps wider by more than `TRACKED_GAP_EM`. The page flow's copy, same
 * values: `letter-spacing/pdf-letter-spacing.ts#TRACKED_WORD`.
 *
 * THE CASE (sd-3764044 p2, 12/12/2026). PowerPoint spaces the letters of « peut être » 0.066 to 0.103 em apart in a line
 * whose other words are set tight (letter gaps −0.03 to 0.02 em); the words around them are 0.41 to 0.52 em away. A word
 * gap of 0.1 em cuts them into « p e ut êtr e ». The line is not tracked (most of its pairs are tight), and the tokens
 * are not all one glyph, so neither rule above sees it.
 *
 * STARTING VALUE TO CALIBRATE: 2 gaps (a three-letter word). Measured: « peut » and « être », 3 gaps each, bounded by 0.41
 * to 0.52 em against a widest inner gap of 0.103 em. WRITTEN LIMIT: a tracked two-letter word (one gap) stays cut; one gap
 * alone does not tell a letter gap from a word gap.
 */
const TRACKED_WORD: TrackedWordRules = { minGaps: 2, evenEm: TRACKED_GAP_EM, maxEm: TRACKING_MAX_EM };

/** Cancels the cuts inside every tracked word (`TRACKED_WORD`). `gaps` in em, NaN where no pair decides. */
function cancelTrackedWordCuts(isCut: boolean[], gaps: readonly number[]): void {
  findTrackedWordGaps(gaps, TRACKED_WORD).forEach((isInside, k) => {
    if (isInside) isCut[k] = false;
  });
}
