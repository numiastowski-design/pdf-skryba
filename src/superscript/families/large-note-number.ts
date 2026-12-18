/** FAMILY « LARGE NOTE NUMBER »: Word sets a note's number at two thirds of the BODY's size, and its note smaller than the
 *  body: the number is then nearly as large as the note it opens, past the general rule's 0.8
 *  (`../rules.ts#SUPERSCRIPT_MAX_SIZE_RATIO`), and the space after it is the body's, wider than one of the note's. The number
 *  was published as a paragraph of its own, its note after it.
 *  Measured on 18/12/2026, 40-School-Improvement p1: « 1 » 8.04 pt (0.67 of the 12 pt body) before a 9 pt note: 0.893 of
 *  its size, raised 0.440 em, 0.370 em of white (one space of 12 pt, 3.33 pt).
 *  THE TWO POPULATIONS: this number, 0.893; the items of the corpus that are no superscript, 0.909 of their line's size
 *  and above, raised 0.500 em and above (`../rules.ts`). The interval is thin, so four readings must agree: digits alone,
 *  the size, the rise, and the white of one space before the line's first word.
 *  Decides: the condition of this family. NOT here: the reseating it allows (`../reseat.ts`).
 *  Called by: `./index.ts`. */
import type { NoteNumberFamily } from "./index";

/** A note number: one to three digits. */
const NOTE_NUMBER = /^\d{1,3}$/u;
/** Starting values to calibrate, from one document: size 0.893 measured, 0.909 refused; rise 0.440 measured, 0.500
 *  refused; white 0.370 em measured, two spaces 0.554 em refused (`./word-spaced-note-number.ts`). */
const MAX_SIZE_RATIO = 0.9;
const MIN_RISE_EM = 0.2;
const MAX_RISE_EM = 0.48;
const MAX_GAP_EM = 0.45;

export const LARGE_NOTE_NUMBER: NoteNumberFamily = {
  name: "large note number",
  maxSizeRatio: MAX_SIZE_RATIO,
  applies: (facts) =>
    NOTE_NUMBER.test(facts.text) &&
    facts.gapEm >= 0 &&
    facts.gapEm <= MAX_GAP_EM &&
    facts.riseEm > MIN_RISE_EM &&
    facts.riseEm <= MAX_RISE_EM,
  specimens: [
    {
      file: "pdf/40-School-Improvement-Planning-Word365.pdf",
      page: 1,
      number: "1",
      noteStart: "Effective practice in ELC improvement planning",
      date: "2026-12-18",
      why: "review of 18/12: « 1 » alone, its note the paragraph after it",
    },
  ],
};
