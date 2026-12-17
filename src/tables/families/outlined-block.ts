/** FAMILY « OUTLINED BLOCK »: a one-column grid that is ONE box drawn around a block of text — its top, bottom and both
 *  sides drawn, no rule between its rows. Word paints a paragraph border around several paragraphs as one box per
 *  paragraph, so the detector reads a grid of one row per paragraph (38-SOP p3: a note and its two bullets, four rows).
 *  The general one-text-column rule publishes it flat, and a bullet's wrapped line, alone in its row, falls out of its
 *  item. The owner, 17/12/2026: a box drawn around a block of text is a ONE-CELL TABLE holding the block (`framed`,
 *  doc-ir); the region is then read as one cell, its rows joined.
 *  Starting values to calibrate, from every one-column region of the fixtures published flat (17/12/2026, 117 regions):
 *   - outlined, two lines or more: 38-SOP p3 (6 lines), 10-lpc (frames around prose, up to a page), 02-jvmalin (a
 *     framed paragraph);
 *   - outlined, ONE line: 18-vie-privee « Section 1 – … » to « Section 12 – … », bordered heading bars (10 regions);
 *   - not outlined: 48-Programme (a rule between its two rows), 10-lpc « A1 », « A4 », « A6 »–« A8 » (top open or
 *     sides 0.50 to 0.72), 55-PA and 02-jvmalin code boxes (no rule at all), 49-GrandSoissons page numbers.
 *  Decides: the condition and the decision of this family. NOT here: the measuring (`../detect/row-ruling.ts`), where
 *  families apply (`./index.ts`), the framed table (`../render/pdf-table-render.ts`).
 *  Called by: `./index.ts`. */
import type { CaseFamily } from "./index";

/** One line in a drawn box is a heading bar (18-vie-privee: 10 of them), not a block of text. */
const MIN_TEXT_LINES = 2;

export const OUTLINED_BLOCK: CaseFamily = {
  name: "outlined block",
  applies: (facts) =>
    facts.contentColumns === 1 && facts.outlined && facts.textLines >= MIN_TEXT_LINES && facts.images === 0,
  decision: "framed",
  specimens: [
    {
      file: "pdf/38-SOP-Video-Appraisals-Word365.pdf",
      page: 3,
      firstColumn: [
        "It should be noted that face-to-face appraisals should take place for the following: New members of the Home " +
          "Office Register of Forensic Pathologists, or the State Pathologist\u2019s Department, Northern Ireland. " +
          "Members who have a different appraiser from last year.",
      ],
      columns: 1,
      date: "2026-12-17",
      why: "a purple Word paragraph border around a note and its two bullets, published flat; a bullet's wrapped line fell out of its item",
    },
  ],
};
