/** FAMILY « ROUNDED BOXES »: a diagram of boxes with rounded corners, each holding its words (19-pmogo p10: the
 *  approval cycle stayed loose text, its boxes' corners being curves; owner, 14/12/2026: a family of its own). A rounded
 *  frame around prose holds words too, but prose refuses the figure on its own (`../vector-figures.ts#refusal`).
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { CurveFamily } from "./index";

/** Starting value to calibrate. Two boxes at least (19-pmogo p10: groups of 2 to 3 touching boxes, 11 in all); every
 *  piece a rounded rectangle holding text. */
const MIN_BOXES = 2;

export const ROUNDED_BOXES: CurveFamily = {
  name: "rounded boxes",
  readsByPiece: true,
  applies: (facts) =>
    facts.pieces >= MIN_BOXES && facts.roundedPieces === facts.pieces && facts.piecesHoldingText === facts.pieces,
  specimens: [
    {
      file: "docx-heading-reel/19-pmogo-commission-des-liberations-conditionnelles-2015-Word.pdf",
      page: 10,
      // Each box's words together (14/12/2026): « Le président approuve les Président mises à jour… » before.
      alt: "Le président approuve les mises à jour annuelles du PMOGO",
      gone: "Spécialiste de la GI",
      date: "2026-12-14",
      why: "a diagram of rounded boxes stayed loose text (design of 14/12/2026, « the next family »)",
    },
    {
      file: "docx-heading-reel/19-pmogo-commission-des-liberations-conditionnelles-2015-Word.pdf",
      page: 9,
      alt: "Président",
      gone: "Spécialiste de la GI",
      date: "2026-12-14",
      why: "the same cycle at its planning stage, read as a table before",
    },
  ],
};
