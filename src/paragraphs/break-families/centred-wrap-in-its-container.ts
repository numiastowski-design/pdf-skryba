/** FAMILY « CENTRED WRAP IN ITS CONTAINER »: a caption centred in a narrow frame, wrapped by Word (01-use-of-force p43,
 *  « Figure 1: Report » 82.8 → 159.9 then « Type Question » 86.8 → 156.0, in a frame 98.9 pt wide). The centred rule
 *  read it right: the next word, « Type » (21.3 pt), did not fit in the room the frame left (21.8 pt, ratio 1.02 against
 *  the 2 of `../pdf-line-breaks.ts#CENTRED_WRAP_RATIO`), so the line goes on. But its verdict was then handed to the
 *  left-margin rule, which measured the room against the PAGE's margin (537.7, 378 pt away) and cut the caption in two.
 *  A centred pair has no left margin to be measured against: when the centred rule finds the wrap, it decides.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { continuesCentredLine, isCentredPair } from "../pdf-line-breaks";
import type { BreakFamily } from "./index";

export const CENTRED_WRAP_IN_ITS_CONTAINER: BreakFamily = {
  name: "centred wrap in its container",
  breaks: false,
  applies: ({ previous, line, containerWidth }) =>
    isCentredPair(previous, line) && continuesCentredLine(previous, line, containerWidth()),
  specimens: [
    {
      file: "docx-heading-reel/01-use_of_force_technical_report_2020-2022_en-Word.pdf",
      page: 43,
      blocks: [/^Figure 1: Report Type Question$/u],
      date: "2026-12-15",
      why: "review of 15/12: a centred caption of two lines published as two paragraphs",
    },
  ],
};
