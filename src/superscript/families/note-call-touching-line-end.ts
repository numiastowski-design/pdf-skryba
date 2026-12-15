/** FAMILY « NOTE CALL TOUCHING THE LINE'S END »: Word sets a note call right after its word, and when that word ends the
 *  line the call starts AT the line's right edge or a hair past it, outside the span the page flow reseats into
 *  (`../reseat.ts`, no trailing reach there: a tight grid's next value may sit just past a line's end). The call stayed
 *  a line of its own, above its line, and was published as a paragraph « 5 » before its sentence, the superscript lost.
 *  Measured on 15/12/2026, three calls of two Word reports: 08-tbs p6 « employees.5 » starts 0.2 pt past its line (12 pt,
 *  0.017 em); 06-sshrcs p8 « Other9 » 0.2 pt past (9.96 pt, 0.020 em), « Institutional representation12 » 0.0 pt (11.04
 *  pt). Calls a hair INSIDE their line (« Canadians.4 », 0.1 pt before its end) already joined: the general rule.
 *  THE TWO POPULATIONS: these calls, 0 to 0.020 em past the line's end; the nearest foreign item past a line's end is the
 *  next column of a grid, a gutter away (`columns/gutter.ts#MIN_GUTTER_PT`, 8 pt: 0.9 em at a 9 pt body). Two readings
 *  must agree: the item is a note NUMBER (one to three digits), and the line ends with no digit: a grid's next value
 *  follows a value (« Total 1 » then « 2 » stays, `../reseat.ordinal.test.ts`), a call follows a word or its punctuation.
 *  Lifts the written limit of 14/12/2026 (`40-School` p1, « school¹ », 0.27 pt past its line).
 *  Decides: the condition of this family. NOT here: the reseating it allows (`../reseat.ts`).
 *  Called by: `./index.ts`. */
import type { TrailingCallFamily } from "./index";

/** A note call: one to three digits. */
const NOTE_CALL = /^\d{1,3}$/u;
/** Starting value to calibrate: above the 0.020 em measured, far below the 0.9 em of a gutter. */
const MAX_TOUCH_EM = 0.1;

export const NOTE_CALL_TOUCHING_LINE_END: TrailingCallFamily = {
  name: "note call touching the line's end",
  applies: (facts) =>
    NOTE_CALL.test(facts.text) && !facts.hostEndsWithDigit && facts.gapEm >= 0 && facts.gapEm <= MAX_TOUCH_EM,
  specimens: [
    {
      file: "docx-heading-reel/08-tbs-open-government-implementation-plan-2015-2016-Word.pdf",
      page: 6,
      call: "5",
      after: "has 1,756 employees.",
      date: "2026-12-15",
      why: "review of 15/12: « 5 » published as a paragraph before its sentence, 0.2 pt past its line",
    },
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 8,
      call: "9",
      after: "1.7% Other",
      date: "2026-12-15",
      why: "review of 15/12: « 9 » a paragraph of its own above « 1.7% Other », 0.2 pt past it",
    },
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 8,
      call: "12",
      after: "Institutional representation",
      date: "2026-12-15",
      why: "review of 15/12: « 12 » a paragraph of its own above its heading, starting at the line's very end",
    },
  ],
};
