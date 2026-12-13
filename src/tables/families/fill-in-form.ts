/** FAMILY « FILL-IN FORM »: a ruled grid whose labels fill one column and whose other column is left blank, to be
 *  written in by hand. The general one-text-column rule published it flat (26/10/2026, aimed at framed code boxes);
 *  the owner, 13/12/2026: « plus logique en table ».
 *  Decides: the condition and the decision of this family. NOT here: where families apply (`./index.ts`).
 *  Called by: `./index.ts`. */
import type { CaseFamily } from "./index";

/** Starting values to calibrate. A blank column narrower than this is a sliver beside the text, not a field. */
const MIN_BLANK_SHARE = 0.25;
/** One row is a framed label, not a form. */
const MIN_ROWS = 2;

export const FILL_IN_FORM: CaseFamily = {
  name: "fill-in form",
  applies: (facts) =>
    facts.drawnColumns >= 2 &&
    facts.rows >= MIN_ROWS &&
    facts.contentColumns === 1 &&
    facts.images === 0 &&
    facts.widestEmptyColumnShare >= MIN_BLANK_SHARE,
  decision: "table",
  specimens: [
    {
      file: "docx-reel/06-homes-england-ims-registration-Word.pdf",
      page: 6,
      firstColumn: [
        "Security Administrator Name",
        "Security Administrator Email Address",
        "Job Title",
        "Contact Telephone Number",
      ],
      columns: 2,
      date: "2026-12-13",
      why: "the owner: « plus logique en table »",
    },
  ],
};
