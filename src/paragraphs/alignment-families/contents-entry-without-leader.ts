/** FAMILY « CONTENTS ENTRY WITHOUT LEADER »: an entry so long that Word left no leader dot before its page number
 *  (14-policing p5, entry 6.2, its page number 111 right after its last word, 83.8 → 539.4 in a body 72 → 540.2) ends
 *  on the right margin like its neighbours, so the general rule read it as set right; without dots, the family « table
 *  of contents line » cannot see it. Its left edge is its neighbours' (6.1, 6.3 and 6.4
 *  start at 83.8 too): a set-right line starts where its length puts it, on no other line's edge. A one-line block
 *  ending in a page number whose left edge lies within `SAME_LINE_PT` of another line the general rule does not call
 *  centred is never right. Its own edge is among those lines (it is not centred): two edges at least are asked.
 *  Measured 15/12/2026: this line, and no other block of the 1179 pages of docx-heading-reel, docx-reel and pdf.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { endsWithPageNumber } from "../pdf-line-breaks";
import type { AlignmentFamily } from "./index";
import { leftsNear } from "./single-line-at-text-edge";

export const CONTENTS_ENTRY_WITHOUT_LEADER: AlignmentFamily = {
  name: "contents entry without leader",
  refuses: ["right"],
  applies: ({ lines, uncentredLefts }) =>
    lines.length === 1 && endsWithPageNumber(lines[0]!.text) && leftsNear(uncentredLefts, lines[0]!.left, 2) === 2,
  specimens: [
    {
      file: "docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf",
      page: 5,
      selects: /par la police 111$/u,
      align: "left",
      date: "2026-12-15",
      why: "a contents entry with no leader dot left, on its neighbours' left edge, read as set right",
    },
  ],
};
