/** FAMILY « WORD-SPACED NOTE NUMBER »: Word writes a footnote as its raised number, ONE SPACE, then the note. The space
 *  puts the number 0.21 to 0.28 em before the note's first word, past the general rule's 0.20 em
 *  (`../rules.ts#LEADING_CALL_GAP_EM`, calibrated on notes set tight, 0.13 to 0.16 em): every note number of those
 *  documents was published as a paragraph of its own, « 58 », its note after it.
 *  Measured on 14/12/2026 over five Word reports (01-use-of-force, 02-policing, 14-policing, 06-sshrcs, 07-gba-plus): 266
 *  raised numbers that end before their note's first word, 0.208 to 0.280 em (the width of one space of the note's
 *  font, Arial 0.278, Calibri 0.226); 2 more at 0.554 (two spaces), left out. The nearest foreign item is the general
 *  rule's guard, a raised smaller LETTER 0.30 em before a line (`extractor/pdf-superscript.fixtures.test.ts`): a letter is
 *  never this family, only DIGITS are, so both readings must agree: a number, and one space.
 *  Decides: the condition of this family. NOT here: the reseating it allows (`../reseat.ts`).
 *  Called by: `./index.ts`. */
import type { NoteNumberFamily } from "./index";

/** A note number: one to three digits. */
const NOTE_NUMBER = /^\d{1,3}$/u;
/** Starting value to calibrate: one space at most, above the 0.280 em measured, below the 0.554 em of two spaces. */
const MAX_GAP_EM = 0.35;

export const WORD_SPACED_NOTE_NUMBER: NoteNumberFamily = {
  name: "word-spaced note number",
  applies: (facts) => NOTE_NUMBER.test(facts.text) && facts.gapEm >= 0 && facts.gapEm <= MAX_GAP_EM,
  specimens: [
    {
      file: "docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf",
      page: 73,
      number: "58",
      noteStart: "Dans 149 de ces 798 incidents",
      date: "2026-12-14",
      why: "review of 06/12 « à revoir »: every note number of the document stood alone (0.277 em)",
    },
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 8,
      number: "4",
      noteStart: "Defined as members from international institutions",
      date: "2026-12-14",
      why: "the same Word note in Calibri, 0.222 em",
    },
  ],
};
