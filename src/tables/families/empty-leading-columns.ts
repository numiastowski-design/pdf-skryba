/** FAMILY « EMPTY LEADING COLUMNS »: a ruled grid whose text lies in its last column, the drawn columns before it empty
 *  in every row. Word draws it when a table of « label | text » rows breaks across a page: the end of the text goes on
 *  the next page, its label cell left empty (07-moj p13, p21; 10-lpc p41; 08-tbs p28). The general one-text-column rule
 *  published it flat (26/10/2026, aimed at framed boxes), the empty columns dropped; the owner, 17/12/2026: « top
 *  continuation table lost, published as body text ».
 *  The condition, in facts already measured (`./index.ts#GridFacts`), two readings that agree:
 *   - THE RULES draw two columns or more (a frame drawing one column is a box around prose, 10-lpc p38, and stays flat);
 *   - THE CELLS leave a column empty in every row, wide enough to be a column (`./fill-in-form.ts#fieldColumnsOf`, its
 *     starting value `MIN_FIELD_SHARE`, 0.05), and no blank follows a filled cell (that would be a field to fill).
 *  Measured on every one-text-column ruled grid of the fixtures (85 regions, 17/12/2026): the four specimens hold blank
 *  columns of 0.16 to 0.53 of the width; every other region holds none (slivers of 4 to 6 pt, 0.008 to 0.013, beside
 *  10-lpc's and 18-rapport's frames). No new threshold.
 *  Decision: the table, its empty columns kept, no header row (a row with a blank is no title row).
 *  Written limit (17/12/2026): tables are not joined across pages; a continued table whose label column holds no cell
 *  of its own on the page (10-lpc p32, a frame of one drawn column under the table of p31) stays flat.
 *  Decides: the condition and the decision of this family. NOT here: the measuring (`./fill-in-form.ts`,
 *  `../render/pdf-table-render.ts`), where families apply (`./index.ts`).
 *  Called by: `./index.ts`. */
import type { CaseFamily } from "./index";

export const EMPTY_LEADING_COLUMNS: CaseFamily = {
  name: "empty leading columns",
  applies: (facts) =>
    facts.contentColumns === 1 &&
    facts.drawnColumns >= 2 &&
    facts.blankFieldShare > 0 &&
    facts.fields === 0 &&
    facts.images === 0,
  decision: "table",
  // FAILS WITH (17/12/2026), each specimen (`./families.fixtures.test.ts`): « tables of the page, first columns:
  // [["Fuller description of your project"]]: expected undefined to be defined » — the continued row published flat.
  specimens: [
    {
      file: "docx-reel/07-moj-data-sharing-guidance-Word.pdf",
      page: 13,
      firstColumn: [""],
      columns: 2,
      date: "2026-12-17",
      why: "the owner: « top continuation table lost, published as body text »",
    },
    {
      file: "docx-reel/07-moj-data-sharing-guidance-Word.pdf",
      page: 21,
      firstColumn: [""],
      columns: 2,
      date: "2026-12-17",
      why: "the owner: « top continuation table (Safe Outputs) lost, body text »",
    },
    {
      file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
      page: 41,
      firstColumn: [""],
      columns: 2,
      date: "2026-12-17",
      why: "the owner: « continuation of A5 Timetable table (table on p40) published as paragraphs »",
    },
    {
      file: "docx-heading-reel/08-tbs-open-government-implementation-plan-2015-2016-Word.pdf",
      page: 28,
      firstColumn: [""],
      columns: 3,
      date: "2026-12-17",
      why: "the same layout, two label columns left empty: found by the measure of 17/12/2026",
    },
  ],
};
