/** FAMILY « OPEN BRACKET »: a line that leaves a bracket open, and the next one, opening on a small letter, closes it:
 *  « (Green only because this is the top-level card AND » then « every signature in the document is verified.) »
 *  (signed_verified p1, review of 18/12/2026). The text is set line by line, short of its margin: the next word would
 *  have fitted (26.9 pt in 75), and the general rule cut the sentence inside its brackets.
 *  Two readings must agree, both of the TEXT, the geometry saying the opposite: the bracket left open above is closed
 *  below before another opens, and the line below opens on a small letter at the same left. A list of steps with a
 *  bracket left open by mistake does not close it on the next line.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { SAME_LINE_PT } from "../rules";
import type { BreakFamily } from "./index";

const OPENS_LOWERCASE = /^\s*\p{Ll}/u;

/** The last round bracket of the text opens. */
const leavesBracketOpen = (text: string): boolean => text.lastIndexOf("(") > text.lastIndexOf(")");
/** The first round bracket of the text closes. */
const closesBracket = (text: string): boolean => {
  const close = text.indexOf(")");
  const open = text.indexOf("(");
  return close >= 0 && (open < 0 || close < open);
};

export const OPEN_BRACKET: BreakFamily = {
  name: "open bracket",
  breaks: false,
  applies: ({ previous, line }) =>
    Math.abs(previous.left - line.left) <= SAME_LINE_PT &&
    leavesBracketOpen(previous.text) &&
    OPENS_LOWERCASE.test(line.text) &&
    closesBracket(line.text),
  specimens: [
    {
      file: "pdf/pdfjs-tests/signed_verified.pdf",
      page: 1,
      blocks: [/\(Green only because this is the top-level card AND every signature in the document is verified\.\)$/u],
      date: "2026-12-18",
      why: "review of 18/12: one sentence in brackets published as two paragraphs",
    },
  ],
};
