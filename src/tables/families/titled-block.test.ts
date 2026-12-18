import { describe, expect, it } from "vitest";

import type { GridFacts } from "./index";
import { TITLED_BLOCK } from "./titled-block";

/** 48-Programme p13 as measured: a filled title row over one row of seven lines, the three boundaries ruled. */
const BLOCK: GridFacts = {
  drawnColumns: 1,
  rows: 2,
  contentColumns: 1,
  blankFieldShare: 0,
  fields: 0,
  images: 0,
  ruledBoundaries: 3,
  closedRows: 1,
  rowsWithText: 2,
  mostLinesInARow: 7,
  outlined: false,
  textLines: 8,
  titleRowFilled: true,
};

describe("family « titled block »", () => {
  it("🔴 keeps a ruled one-column grid whose first row alone is filled", () => {
    // FAILS WITH (18/12/2026): Cannot find module './titled-block' — no family yet.
    expect(TITLED_BLOCK.applies(BLOCK)).toBe(true);
  });

  it("leaves its measured neighbours flat", () => {
    // 10-lpc « A1 Background »: the same fills over open prose, two boundaries ruled of three.
    expect(TITLED_BLOCK.applies({ ...BLOCK, drawnColumns: 3, ruledBoundaries: 2, mostLinesInARow: 28 })).toBe(false);
    // A framed text section, no title bar.
    expect(TITLED_BLOCK.applies({ ...BLOCK, titleRowFilled: false })).toBe(false);
    // 18-vie-privee « Section 2 – … »: a heading bar, one row.
    expect(TITLED_BLOCK.applies({ ...BLOCK, rows: 1, rowsWithText: 1, ruledBoundaries: 2 })).toBe(false);
  });
});
