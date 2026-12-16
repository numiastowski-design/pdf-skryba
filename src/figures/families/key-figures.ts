/** FAMILY « KEY FIGURES »: a row of pictograms, each with its big numbers and their small labels beside it (06-sshrcs
 *  p10: under « Committee Member Surveys and Observer Reports: Overview and Key Findings », two round yellow icons came
 *  out alone, then « member surveys 8 observer reports (from nine », « observers) » as scrambled paragraphs; owner,
 *  16/12/2026: the block is ONE picture, where it stands, its words in the picture's alternative text, its text no longer
 *  searchable, a clean render being the aim since 10/11/2026).
 *  The CONDITION, in measured facts (`./key-figure-facts.ts`): two pictograms at least; the two readings agree (every
 *  pictogram's column holds a key figure and a smaller label, and every key figure in the row's height lies in a
 *  column); the row's box holds no other word and no other mark; no line of a column reads as prose. Else abstain.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { KeyFigureFamily } from "./index";

/** Starting value to calibrate. Two pictograms at least (06 p10: 2); one icon beside one number is a paragraph's
 *  ornament as often as a block. */
const MIN_PICTOGRAMS = 2;

export const KEY_FIGURES: KeyFigureFamily = {
  name: "key figures",
  applies: (facts) =>
    facts.pictograms >= MIN_PICTOGRAMS &&
    facts.withFigures === facts.pictograms &&
    facts.looseFigures === 0 &&
    facts.strangers === 0 &&
    facts.proseLines === 0 &&
    facts.otherMarks === 0,
  specimens: [
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 10,
      alt: "352 completed committee member surveys 14 competitions surveyed 39.5% response rate 8 observer reports",
      gone: "observers)",
      date: "2026-12-16",
      why: "two pictograms and their key figures came out as two loose pictures and scrambled lines (owner, 16/12/2026)",
    },
  ],
};
