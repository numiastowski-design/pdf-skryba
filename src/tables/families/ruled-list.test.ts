import { describe, expect, it } from "vitest";

import type { GridFacts } from "./index";
import { RULED_LIST } from "./ruled-list";

/** 07-gba p16 as measured: 39 rows, every boundary ruled, every row a closed box holding one line of text. */
const LIST: GridFacts = {
  drawnColumns: 1,
  rows: 39,
  contentColumns: 1,
  blankFieldShare: 0,
  fields: 0,
  images: 0,
  ruledBoundaries: 40,
  closedRows: 39,
  rowsWithText: 39,
  mostLinesInARow: 1,
  outlined: false,
  textLines: 39,
  titleRowFilled: false,
};

describe("family « ruled list »", () => {
  it("keeps a one-column grid whose every row is a closed box of one or two lines", () => {
    // FAILS WITH (16/12/2026): Cannot find module './ruled-list' — no family yet.
    expect(RULED_LIST.applies(LIST)).toBe(true);
    expect(RULED_LIST.applies({ ...LIST, rows: 3, ruledBoundaries: 4, closedRows: 3, rowsWithText: 3 })).toBe(true);
    expect(RULED_LIST.applies({ ...LIST, mostLinesInARow: 2 })).toBe(true);
  });

  it("abstains as soon as one fact fails", () => {
    // Two rows: a framed pair, not a list.
    expect(RULED_LIST.applies({ ...LIST, rows: 2, ruledBoundaries: 3, closedRows: 2, rowsWithText: 2 })).toBe(false);
    // A boundary without its rule (a chart's last band, a frame's open side).
    expect(RULED_LIST.applies({ ...LIST, ruledBoundaries: 39 })).toBe(false);
    // Chart gridlines: every boundary ruled, no row closed (06 p38).
    expect(RULED_LIST.applies({ ...LIST, closedRows: 0 })).toBe(false);
    expect(RULED_LIST.applies({ ...LIST, closedRows: 38 })).toBe(false);
    // An empty box among the rows.
    expect(RULED_LIST.applies({ ...LIST, rowsWithText: 38 })).toBe(false);
    // A framed text section: rows of many lines (48-Programme p5, median 8).
    expect(RULED_LIST.applies({ ...LIST, mostLinesInARow: 3 })).toBe(false);
    // Two content columns are not a one-column list.
    expect(RULED_LIST.applies({ ...LIST, contentColumns: 2, drawnColumns: 2 })).toBe(false);
  });
});
