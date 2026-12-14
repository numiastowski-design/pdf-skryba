/** FAMILY « FRAMED SIDE BOX »: a framed box of a few lines on one side of the page, body text beside it on the other.
 *  The general search wants text on both sides at every height, and the box's own line spacing (23-inca p3: 12.2 pt
 *  against the body's 13.4) let its column open only partway down: the box's first lines were read across the page,
 *  mixed with the heading beside them. The owner, 14/12/2026: « correct it », as a family.
 *  Decides: the condition of this family. NOT here: the column line it draws (`./index.ts#withFamilyColumns`).
 *  Called by: `./index.ts`.
 *  Accepted limit (14/12/2026): the column ends with the box, so a label beside the box's last line is cut from the list
 *  under it (23-inca p3, « Population PERSONNES D'AGE > 74 ans » in the row, its four ages after it); order and words kept. */
import type { ColumnFamily } from "./index";

/** Starting values to calibrate. A box wider than this share of the page is a block across it, not a side box. */
const MAX_WIDTH_SHARE = 0.5;
/** One line inside or beside is a label, not a box beside a text. */
const MIN_LINES = 2;
/** The white between the text beside and the box, at least: below it the two touch. */
const MIN_GAP_PT = 6;

export const FRAMED_SIDE_BOX: ColumnFamily = {
  name: "framed side box",
  applies: (facts) =>
    facts.widthShare <= MAX_WIDTH_SHARE &&
    facts.linesInside >= MIN_LINES &&
    facts.linesBeside >= MIN_LINES &&
    !facts.crossed &&
    facts.gap >= MIN_GAP_PT,
  specimens: [
    {
      file: "docx-heading-reel/23-inca-methodologie-donnees-cancerologie-10.2025-Word.pdf",
      page: 3,
      boxWhole: "Note : En cas de personnes avec plusieurs classes d’âge",
      besideAlone: "2. Classes d’âge",
      date: "2026-12-14",
      why: "the owner, on the published page: « correct it », a new family",
    },
  ],
};
