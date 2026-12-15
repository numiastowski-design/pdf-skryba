/** FAMILY « MARGIN PAST THE TEXT AREA »: the segment's right margin is its widest line's right edge
 *  (`../pdf-paragraphs.ts#measureSegment`, a written limit there: one line wider than the others sets the margin of all),
 *  and on 07-gba-plus p7 that line is a figure caption set beside the text, out to 577.4, past the document's body text
 *  area. Against it the footnote line « 4 Page 8 GC HR and Pay – … Open Government » (72.0 → 526.6) left 50.8 pt of room,
 *  and its wrapped link « Portal (canada.ca) » (25.7 pt) was published as a paragraph of its own.
 *  The condition: the margin lies past the document's body text area, both lines lie inside it, and against the area's
 *  edge the break is NOT deliberate: the area is the margin these lines were set against. A line that crosses the area's
 *  edge itself, or a margin inside the area, is none of this family's business: the general rule answers.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { isCentredPair, isDeliberateBreak } from "../pdf-line-breaks";
import type { BreakFamily } from "./index";

export const MARGIN_PAST_THE_TEXT_AREA: BreakFamily = {
  name: "margin past the text area",
  breaks: false,
  applies: ({ previous, line, marginRight, bodyTextRight }) =>
    bodyTextRight !== undefined &&
    marginRight > bodyTextRight &&
    previous.right <= bodyTextRight &&
    line.right <= bodyTextRight &&
    !isCentredPair(previous, line) &&
    !isDeliberateBreak(previous, line, bodyTextRight),
  specimens: [
    {
      file: "docx-heading-reel/07-gba-plus-analysis-report-virtual-assistant-Word.pdf",
      page: 7,
      blocks: [/^4 Page 8 GC HR and Pay – AI Virtual Assistant - .*Open Government Portal \(canada\.ca\)$/u],
      date: "2026-12-15",
      why: "review of 15/12: the second line of a footnote, a link going on, published as a paragraph of its own",
    },
  ],
};
