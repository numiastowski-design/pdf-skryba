/** FAMILY « MARKED NOTE »: the notes under a table open on a raised mark that is no bare number: « (1) », « (2) », « * ».
 *  The word-spaced family takes digits alone, so each mark was published as a paragraph of its own, its note after it.
 *  Measured on 18/12/2026, 49-GrandSoissons-RPQS: p11 « (1) » 6 pt before a 9 pt note, 0.258 em of white, raised 0.333 em;
 *  « (2) » the same, 0.471 em (a justified line stretches its space); p4 « * » 6.48 pt before 9.96 pt, 0.205 em, raised
 *  0.349 em. THE TWO POPULATIONS: these marks, 0.205 to 0.471 em; the nearest foreign item before a line's left edge is
 *  the column beside it, a gutter away (`columns/gutter.ts#MIN_GUTTER_PT`, 8 pt: 0.9 em at a 9 pt body).
 *  Two readings must agree: the TEXT is a note mark and nothing else, and the GEOMETRY (smaller, raised, right before the
 *  line). A raised word or a lone parenthesis is none.
 *  Decides: the condition of this family. NOT here: the reseating it allows (`../reseat.ts`).
 *  Called by: `./index.ts`. */
import type { NoteNumberFamily } from "./index";

/** One or two digits in brackets, or one to three stars. */
const NOTE_MARK = /^(?:\(\d{1,2}\)|\*{1,3})$/u;
/** Starting value to calibrate: above the 0.471 em of a stretched space, below the 0.9 em of a gutter. */
const MAX_GAP_EM = 0.6;
/** A mark less raised than this shares its note's baseline (`../rules.ts#SUPERSCRIPT_MIN_RISE_EM`, 0.333 em measured). */
const MIN_RISE_EM = 0.2;

export const MARKED_NOTE: NoteNumberFamily = {
  name: "marked note",
  applies: (facts) =>
    NOTE_MARK.test(facts.text) && facts.gapEm >= 0 && facts.gapEm <= MAX_GAP_EM && facts.riseEm > MIN_RISE_EM,
  specimens: [
    {
      file: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
      page: 11,
      number: "(1)",
      noteStart: "Rajouter autant de lignes",
      date: "2026-12-18",
      why: "review of 18/12: « (1) », its note, « (2) », its note, four paragraphs under the table",
    },
    {
      file: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
      page: 11,
      number: "(2)",
      noteStart: "L’assujettissement à la TVA",
      date: "2026-12-18",
      why: "the second note, its space stretched by the justified line (0.471 em)",
    },
    {
      file: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
      page: 4,
      number: "*",
      noteStart: "Approbation en assemblée délibérante",
      date: "2026-12-18",
      why: "review of 18/12: the star of a page's only note, alone above it",
    },
  ],
};
