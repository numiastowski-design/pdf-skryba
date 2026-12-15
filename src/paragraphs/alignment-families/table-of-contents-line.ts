/** FAMILY « TABLE OF CONTENTS LINE »: an entry such as « 3.1 Data Cleaning, Validation, … 30 » starts at an indent and
 *  ends on the right margin, so the general rule read it as set right (02-policing p4: 29 entries; 10-lpc p3: 32). A
 *  block one of whose lines ends in leader dots and a page number (`../pdf-line-breaks.ts#endsWithShortPageLeader`) is
 *  never right. Measured 15/12/2026: every entry of both pages carries
 *  it on one line at least; two lines do not (10-lpc « … (TUPE) ... 19 », 02 « … of Force by Police .. 98 », fewer dots
 *  than the reader asks), each sharing its block with a line that does.
 *  A leader of two or three dots counts too (`endsWithShortPageLeader`): an entry that nearly fills its line keeps only
 *  « .. » before its number (01, 02 and 14-policing p5); refusing « right » to a prose line ending in an ellipsis and a
 *  number costs a left alignment, no more.
 *  Tried and dropped the same day: « right only when the left gap is wider than the line ». It took the right-set
 *  running header of 10-lpc (« ITT Reference Number: LPC 2026/03 », 307.8 wide, gap 165.9) and its contact block (an
 *  e-mail line 237 wide, gap 230) to the left.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { endsWithShortPageLeader } from "../pdf-line-breaks";
import type { AlignmentFamily } from "./index";

export const TABLE_OF_CONTENTS_LINE: AlignmentFamily = {
  name: "table of contents line",
  refuses: ["right"],
  applies: ({ lines }) => lines.some((line) => endsWithShortPageLeader(line.text)),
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
      file: "docx-heading-reel/01-use_of_force_technical_report_2020-2022_en-Word.pdf",
      page: 5,
      selects: /Use of Force by Police \.\. 81$/u,
      align: "left",
      date: "2026-12-15",
      why: "an entry so long that Word left two leader dots before its page number, read as set right",
    },
    {
      file: "docx-heading-reel/02-policing_ara_technical_report_2026_en-Word.pdf",
      page: 5,
      selects: /Use of Force by Police \.\. 98$/u,
      align: "left",
      date: "2026-12-15",
      why: "the same entry, two leader dots",
    },
    {
      file: "docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf",
      page: 5,
      selects: /la force a été utilisée \.\. 101$/u,
      align: "left",
      date: "2026-12-15",
      why: "the same, in French",
    },
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 2,
      selects: /^Our Reference: LPC 2026\/03 Date: 13 July 2026$/u,
      align: "right",
      date: "2026-12-15",
      why: "a genuine right-set block, without leader dots: it stays right",
    },
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 2,
      selects: /^ITT Reference Number: LPC 2026\/03 2$/u,
      align: "right",
      date: "2026-12-15",
      why: "the running header, set right and wider than its left gap: it stays right (owner, 15/12/2026)",
    },
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 2,
      selects: /^Low Pay Commission Contact: Ronia Salman Email Address/u,
      align: "right",
      date: "2026-12-15",
      why: "the contact block, set right; its e-mail line is wider than its left gap: it stays right (owner, 15/12/2026)",
    },
  ],
};
