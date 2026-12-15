/** FAMILY « TABLE OF CONTENTS LINE »: an entry such as « 3.1 Data Cleaning, Validation, … 30 » starts at an indent and
 *  ends on the right margin, so the general rule read it as set right (02-policing p4: 29 entries; 10-lpc p3: 32). A
 *  line set right leaves more room on its left than it fills: a line is a right candidate only when its left gap is
 *  WIDER than the line itself. A comparison, no constant; a tie is no candidate.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { AlignmentFamily } from "./index";

export const TABLE_OF_CONTENTS_LINE: AlignmentFamily = {
  name: "table of contents line",
  refuses: ["right"],
  applies: ({ lines, container }) => lines.some((line) => line.left - container.left <= line.right - line.left),
  specimens: [
    {
      file: "docx-heading-reel/02-policing_ara_technical_report_2026_en-Word.pdf",
      page: 4,
      selects: /… ?\d+$/u,
      align: "left",
      date: "2026-12-15",
      why: "table of contents entries from an indent to the right margin, read as set right",
    },
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 3,
      selects: /… ?\d+$/u,
      align: "left",
      date: "2026-12-15",
      why: "the same, in a tender's contents",
    },
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 2,
      selects: /^Our Reference: LPC 2026\/03 Date: 13 July 2026$/u,
      align: "right",
      date: "2026-12-15",
      why: "a genuine right-set block, narrower than its left gap: it stays right",
    },
  ],
};
