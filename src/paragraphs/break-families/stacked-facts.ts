/** FAMILY « STACKED FACTS »: a block of short facts, one per line and no bullet (« 21.5% Assistant Professor » then
 *  « 10.3% Other »; « English: speak 99%, … » then « French: speak 68.5%, … »). Each line is an item, but nothing in the
 *  geometry says so: the next line's first word did not fit in the room left (06-sshrcs p8: « 10.3% » is 25.0 pt wide,
 *  3.8 pt of spare against the 4.5 the rule asks; « French: » 30.3 pt for 6.9 pt left), so the lines were joined.
 *  Two readings must agree: both lines start at the same left, and their first words have the same SHAPE (each capital
 *  read A, each run of small letters a, each run of digits 9: « 21.5% » and « 10.3% » read « 9.9% », « English: » and
 *  « French: » read « Aa: »), a shape that carries a digit or ends with a colon. Prose wraps on words, whose shapes are
 *  letters alone (« a », « Aa »): a sentence going on never starts its next line with the shape of its first one's
 *  figure or label but by chance, and a family vetoes the join only when both do.
 *  A line ending on a COMMA is no finished fact: its sentence goes on, and the family leaves the pair to the general rule
 *  (55-PA p19, 18/12/2026: « 4,383 in 2017-2018; … Most of these requests, » then « 24,038 in total, were beyond… », two
 *  first words of one shape, cut in mid-sentence).
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { SAME_LINE_PT } from "../rules";
import type { BreakFamily } from "./index";

/** A LABEL OF TWO WORDS closed by a colon reads as one head (signed_verified p1, 17/12/2026: « Status row: … » then
 *  « Certificate row: … », both « Aa a: », were glued: the second's first word, 49.5 pt, did not fit in 37.8). Two words
 *  is what was measured (« Status row: », « Certificate row: », « Toolbar icon: »); a colon after more words is a
 *  sentence's. */
const TWO_WORD_LABEL = /^\s*(\S+\s+\S+:)(?=\s)/u;
/** A first word's shape — or a two-word label's: each capital A, each run of small letters a, each run of digits 9, the
 *  rest as it is. */
const shapeOf = (text: string): string =>
  (TWO_WORD_LABEL.exec(text)?.[1] ?? /^\s*(\S+)/u.exec(text)?.[1] ?? "")
    .replace(/\s+/gu, " ")
    .replace(/\p{Lu}/gu, "A")
    .replace(/\p{Ll}+/gu, "a")
    .replace(/\p{Nd}+/gu, "9");
const ENDS_ON_A_COMMA = /,\s?$/u;
/** A shape that is a figure or a label: it carries a digit, or ends with a colon. */
const isFactShape = (shape: string): boolean => shape.includes("9") || shape.endsWith(":");

export const STACKED_FACTS: BreakFamily = {
  name: "stacked facts",
  breaks: true,
  applies: ({ previous, line }) => {
    if (Math.abs(previous.left - line.left) > SAME_LINE_PT || ENDS_ON_A_COMMA.test(previous.text)) return false;
    const shape = shapeOf(line.text);
    return isFactShape(shape) && shapeOf(previous.text) === shape;
  },
  specimens: [
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 8,
      blocks: [
        /^English: speak 99%, read 99%, write 99%, aural 98%$/u,
        /^French: speak 68\.5%, read 84%, write 60%, aural 81%$/u,
        /^21\.5% Assistant Professor$/u,
        /^10\.3% Other$/u,
      ],
      date: "2026-12-15",
      why: "review of 15/12: two lines of figures, each its own fact, published as one paragraph",
    },
    {
      file: "pdf/pdfjs-tests/signed_verified.pdf",
      page: 1,
      blocks: [/^Status row: GREEN check, "Status: Signature verified"\.$/u, /^Certificate row: GREEN check, /u],
      date: "2026-12-17",
      why: "review of 17/12: « Status row: … » and « Certificate row: … », two lines of the PDF, glued",
    },
  ],
};
