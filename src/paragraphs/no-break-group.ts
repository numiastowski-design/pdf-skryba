/** THE FIRST NO-BREAK GROUP OF A LINE: the words a word processor keeps together at a line end, measured on glyphs.
 *  Decides: which words of a line's start form one unit that cannot be split at a line end, and its width.
 *  Not here: what the width is compared with (`./pdf-line-breaks.ts#isDeliberateBreak`).
 *
 *  WHY (16/12/2026, 35 cuts in mid-sentence over the review of 15 documents): a word processor sets a NO-BREAK SPACE in
 *  « 45 services », « 40 000 employés », « 6 décembre », « « impliqué » », « p. ex. », « race A » ». Its PDF draws it as
 *  an ordinary space glyph (code 32, 14-policing-fr p35: « 45 », then a space 3.34 pt, then « services »), so the
 *  no-break space itself cannot be read. Its CONVENTIONS can: the question « would the next word have fitted? » asked of
 *  « 45 » alone (13.4 pt in 62.7 pt of room) said yes, and cut the sentence; asked of « 45 services » (60.8 pt) it says no.
 *
 *  The groups read, from the no-break spaces of French and English typesetting:
 *   - a NUMBER keeps the word after it (unit, month, thousands: « 45 services », « 40 000 employés », « 6 décembre »);
 *   - a PERCENTAGE keeps the word after it when that word opens on a small letter (« 4% decrease », 55-PA p14, 18/12/2026:
 *     « an approximate » / « 4% decrease », 15.9 pt for the figure in 46 pt of room, cut the sentence). Before a capital
 *     it opens a fact of a list, which the line above does not hold (06-sshrcs p8: « 16% Racialized people… » then
 *     « 6.8% Prefer not to answer », « 39% Associate Professor » then « 28.6% Full Professor »);
 *   - an OPENING mark set alone keeps its word (« « impliqué »);
 *   - a single-letter ABBREVIATION or initial keeps its word (« (p. ex., », « M. Dupont »);
 *   - a word keeps the CLOSING mark set after it (« A » »);
 *   - a DATE is one group (« 6 décembre 2024 », « March 31st, 2020 »).
 *  A number glued to its comma or stop (« 2024, ») ends its group: a sentence goes on after it, not a unit.
 *
 *  A GAP WIDER THAN `NO_BREAK_GAP_EM` between two words is no space at all: a flattened table row's cells keep apart.
 *  Starting value to calibrate: word spaces measured 0.28 em (14-policing-fr p35, ragged text); a justified line
 *  stretches its spaces below 1 em; the cells of a row stand several ems apart. */

/** A glyph as the group reads it: its text, where it starts, its advance and its height (the font size). */
export interface GroupGlyph {
  text: string;
  x: number;
  width: number;
  height: number;
}

const NO_BREAK_GAP_EM = 1;

const OPENING = '«“‘"(\\[';
/** A number, maybe after opening marks, maybe an ordinal: « 45 », « (1,9 », « 40 », « 000 », « 1er ». */
const NUMBER = new RegExp(`^[${OPENING}]*\\d+(?:[.,]\\d+)*(?:er|re|e|st|nd|rd|th)?$`, "u");
/** A percentage, maybe after opening marks: « 4% ». */
const PERCENTAGE = new RegExp(`^[${OPENING}]*\\d+(?:[.,]\\d+)*%$`, "u");
const OPENS_LOWERCASE = /^\p{Ll}/u;
/** Opening marks alone: « « ». */
const OPENING_ALONE = new RegExp(`^[${OPENING}]+$`, "u");
/** One letter and its stop, maybe after opening marks: « p. », « (p. », « M. ». */
const INITIAL = new RegExp(`^[${OPENING}]*\\p{L}\\.$`, "u");
/** Closing marks alone, maybe with their punctuation: « » », « », ». Not the colon, semicolon, exclamation and question
 *  marks French also sets after a no-break space: « Absences : 6 demi-journées » (18-Composition p1, 16/12/2026) opens a
 *  line of its own after a legend, and « Absences : » would no longer have fitted where « Absences » did. */
const CLOSING_ALONE = /^[»”’)\]]+[.,;:]*$/u;
/** A year, maybe followed by its punctuation: « 2024, ». */
const YEAR = /^\d{4}[.,;:)]*$/u;
/** A day, maybe an ordinal, maybe followed by its comma: « 31st, », « 6 ». */
const DAY = /^\d{1,2}(?:er|st|nd|rd|th)?,?$/u;
/** A capitalised word, letters only: « March ». */
const CAPITALISED = /^\p{Lu}\p{Ll}+$/u;

interface Word {
  text: string;
  left: number;
  right: number;
  height: number;
}

/** The words of a line in reading order, blanks dropped. A gap past `NO_BREAK_GAP_EM` with no blank drawn in it also
 *  separates two words: a row's cells may be set apart by position alone. */
const wordsOf = (glyphs: readonly GroupGlyph[]): Word[] => {
  const words: Word[] = [];
  let current: Word | undefined;
  for (const glyph of glyphs) {
    if (glyph.text.trim().length === 0) {
      current = undefined;
      continue;
    }
    if (current !== undefined && glyph.x - current.right > NO_BREAK_GAP_EM * glyph.height) current = undefined;
    if (current === undefined) {
      current = { text: "", left: glyph.x, right: glyph.x, height: glyph.height };
      words.push(current);
    }
    current.text += glyph.text;
    current.right = glyph.x + glyph.width;
    current.height = Math.max(current.height, glyph.height);
  }
  return words;
};

/** A year after a word (« décembre 2024 », « 31st, 2020 ») ends its date: it keeps no word after it. */
const closesADate = (word: Word, before: Word | undefined): boolean =>
  YEAR.test(word.text) && before !== undefined && !NUMBER.test(before.text);

/** Whether `word` keeps `next` on its line; `before` is the word that kept `word`, if any. A DATE is one group: a day keeps
 *  its month (a number keeps its word), the month kept by a day keeps its year (« 6 décembre 2024 »), and in English a
 *  month keeps its day, the day and its comma their year (« March 31st, 2020 »). */
const keepsNext = (word: Word, next: Word, before: Word | undefined): boolean =>
  next.left - word.right <= NO_BREAK_GAP_EM * Math.max(word.height, next.height) &&
  ((NUMBER.test(word.text) && !closesADate(word, before)) ||
    (PERCENTAGE.test(word.text) && OPENS_LOWERCASE.test(next.text)) ||
    OPENING_ALONE.test(word.text) ||
    INITIAL.test(word.text) ||
    CLOSING_ALONE.test(next.text) ||
    (YEAR.test(next.text) && ((before !== undefined && NUMBER.test(before.text)) || DAY.test(word.text))) ||
    (CAPITALISED.test(word.text) && DAY.test(next.text)));

/** The width of the line's first no-break group, from its first ink to the end of its last word; 0 without glyphs. */
export const measureFirstGroupWidth = (glyphs: readonly GroupGlyph[]): number => {
  const words = wordsOf(glyphs);
  if (words.length === 0) return 0;
  let last = 0;
  while (last + 1 < words.length && keepsNext(words[last]!, words[last + 1]!, words[last - 1])) last += 1;
  return words[last]!.right - words[0]!.left;
};
