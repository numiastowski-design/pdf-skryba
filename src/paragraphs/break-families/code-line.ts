/** FAMILY « CODE LINE »: a short line, then a line that is ONE token with figures and no small letter, a reference set on
 *  a line of its own (« Accusé de réception en préfecture » then « 002-240200477-20220922-22_02823-DE », the stamp of
 *  49-GrandSoissons p27, review of 18/12/2026). The widest line of the stamp sets its margin, 172.8 pt, so the code
 *  « did not fit » after a line ending at 153.1. The counterpart of CAPITAL LINES (`./capital-lines.ts`), which parts the
 *  code from the line under it.
 *  Two readings must agree: the TEXT (the whole line is the code, `MIN_CODE_CHARS` at least) and the GEOMETRY against the
 *  document's body text area (`../body-text-area.ts`): the code would have fitted before its edge, and the line above
 *  fills at most `MAX_LINE_SHARE` of its room.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { SAME_LINE_PT } from "../rules";
import { isDeliberateBreak } from "../pdf-line-breaks";
import type { BreakFamily } from "./index";

/** Starting value to calibrate: the code measured has 34 characters; under 8, a year, an amount, a short number. */
const MIN_CODE_CHARS = 8;
/** Starting value to calibrate: 0.19 on 49-GrandSoissons p27; the value of CAPITAL LINES, whose two populations are
 *  letterhead lines (0.36 at most) and lines wrapped at their full measure (0.68 at least). */
const MAX_LINE_SHARE = 0.5;

const isCode = (text: string): boolean => {
  const line = text.trim();
  return line.length >= MIN_CODE_CHARS && /\d/u.test(line) && !/[\s\p{Ll}]/u.test(line);
};

export const CODE_LINE: BreakFamily = {
  name: "code line",
  breaks: true,
  applies: ({ previous, line, bodyTextRight }) =>
    bodyTextRight !== undefined &&
    Math.abs(previous.left - line.left) <= SAME_LINE_PT &&
    isCode(line.text) &&
    previous.right - previous.left <= MAX_LINE_SHARE * (bodyTextRight - previous.left) &&
    isDeliberateBreak(previous, line, bodyTextRight),
  specimens: [
    {
      file: "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf",
      page: 27,
      blocks: [/^Accusé de réception en préfecture$/u, /^002-240200477-20220922-22_02823-DE$/u],
      date: "2026-12-18",
      why: "review of 18/12: the code of a stamp glued to the line above it",
    },
  ],
};
