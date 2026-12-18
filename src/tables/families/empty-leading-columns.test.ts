import { describe, expect, it } from "vitest";

import { EMPTY_LEADING_COLUMNS } from "./empty-leading-columns";
import type { GridFacts } from "./index";

/** 07-moj p13 as measured: a table of two drawn columns continued from p12, its label column empty (114 of 482 pt), its
 *  text column holding the end of the row. */
const CONTINUED: GridFacts = {
  drawnColumns: 2,
  rows: 1,
  contentColumns: 1,
  blankFieldShare: 0.24,
  fields: 0,
  images: 0,
  ruledBoundaries: 0,
  closedRows: 0,
  rowsWithText: 1,
  mostLinesInARow: 16,
  outlined: false,
  textLines: 16,
  titleRowFilled: false,
};

describe("family « empty leading columns »", () => {
  it("keeps a grid whose text column follows drawn columns left empty", () => {
    // FAILS WITH (17/12/2026): Cannot find module './empty-leading-columns' — no family yet.
    expect(EMPTY_LEADING_COLUMNS.applies(CONTINUED)).toBe(true);
    // 08-tbs p28: three drawn columns, the first two empty (0.53 of the width).
    expect(EMPTY_LEADING_COLUMNS.applies({ ...CONTINUED, drawnColumns: 3, blankFieldShare: 0.53 })).toBe(true);
  });

  it("abstains as soon as one fact fails", () => {
    // A frame of one column (10-lpc p38), or slivers beside it (10-lpc p36: 5 | 441 | 5): no blank column.
    expect(EMPTY_LEADING_COLUMNS.applies({ ...CONTINUED, drawnColumns: 1, blankFieldShare: 0 })).toBe(false);
    expect(EMPTY_LEADING_COLUMNS.applies({ ...CONTINUED, drawnColumns: 3, blankFieldShare: 0 })).toBe(false);
    // A blank AFTER a filled cell is a field to fill: the form's family, not this one.
    expect(EMPTY_LEADING_COLUMNS.applies({ ...CONTINUED, fields: 1 })).toBe(false);
    // Two content columns: the general rules publish the table.
    expect(EMPTY_LEADING_COLUMNS.applies({ ...CONTINUED, contentColumns: 2 })).toBe(false);
    // A picture in the grid: the render keeps the table already, its empty columns dropped.
    expect(EMPTY_LEADING_COLUMNS.applies({ ...CONTINUED, images: 1 })).toBe(false);
  });
});
