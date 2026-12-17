/** FAMILY « LAST ROW PAST THE FRAME »: a table whose last row exists under some of its columns only — Word draws a
 *  multi-column list of figures cut into side-by-side blocks, one block a row longer than the others. The vote reads the
 *  grid down to where every column ends (`../detect/vector-grid.ts`), so the longer block's last row fell outside it and
 *  its text leaked into the paragraph below.
 *  Seen (17/12/2026): `55-PA` (Word) p28, « 22.4 | 0 » under two of six columns (x 214.1 to 397.5, y 672.6 to 683.4),
 *  published as « 22.4 0 3.3 Exclusions ».
 *  The condition, readings that agree (measured by `../refine/foot-row.ts`):
 *   - THE INK: `MIN_VERTICALS` thin verticals or more stand on column boundaries of the grid, start at its bottom and run
 *     down a row's height (`ROW_HEIGHT_SHARE`, of the median row height), and a thin horizontal at their foot closes them;
 *   - THE GRID: `MIN_ROWS` rows or more, every row boundary ruled across;
 *   - THE TEXT: the band under the grid down to that foot holds text, and all of it between the outer verticals.
 *  Decision: the grid gets one more row, down to that foot; its cells outside the frame are empty.
 *  Decides: the condition of this family. NOT here: the measuring and the row (`../refine/foot-row.ts`).
 *  Called by: `../refine/foot-row.ts`. */
import type { FamilySpecimen } from "./index";

/** What `../refine/foot-row.ts` measures under a ruled grid. */
export interface FootRowFacts {
  readonly rows: number;
  /** Row boundaries, top and bottom included, a thin rule draws across the grid. */
  readonly ruledBoundaries: number;
  /** Column boundaries carrying a thin vertical that runs from the grid's bottom down to one common foot. */
  readonly verticalsBelow: number;
  /** That foot's distance under the grid, as a share of the grid's median row height. */
  readonly depthShare: number;
  /** A thin horizontal at the foot runs from the first such vertical to the last. */
  readonly isClosed: boolean;
  /** Text lines in the band down to the foot, between the outer verticals, and elsewhere across the grid's width. */
  readonly textInside: number;
  readonly textOutside: number;
}

/** Starting value to calibrate (17/12/2026, the 193 fixture PDFs): the specimen draws three; two is the least that
 *  frames a cell. A single vertical under a grid is a chart's axis or a list's rule. */
const MIN_VERTICALS = 2;

/** Starting values to calibrate: the specimen's foot lies 1.01 row heights under the grid (10.8 pt for 10.9). A
 *  second table drawn just below starts with a gap first, its verticals not touching the grid's bottom. */
const ROW_HEIGHT_SHARE = { min: 0.6, max: 1.6 };

/** Starting value to calibrate: a frame of a header and a row, or a box, is too little to tell a table cut short. */
const MIN_ROWS = 3;

export interface FootRowFamily {
  readonly name: string;
  readonly applies: (facts: FootRowFacts) => boolean;
  readonly specimens: readonly FamilySpecimen[];
}

export const FOOT_ROW_PAST_FRAME: FootRowFamily = {
  name: "last row past the frame",
  applies: (facts) =>
    facts.rows >= MIN_ROWS &&
    facts.ruledBoundaries === facts.rows + 1 &&
    facts.verticalsBelow >= MIN_VERTICALS &&
    facts.depthShare >= ROW_HEIGHT_SHARE.min &&
    facts.depthShare <= ROW_HEIGHT_SHARE.max &&
    facts.isClosed &&
    facts.textInside > 0 &&
    facts.textOutside === 0,
  specimens: [
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 28,
      firstColumn: ["19(1)(d)", "19(1)(e)", "19(1)(f)", "20", "21", ""],
      columns: 6,
      date: "2026-12-17",
      why: "« 22.4 | 0 », the last row of the middle block, leaked as « 22.4 0 3.3 Exclusions »",
    },
  ],
};
