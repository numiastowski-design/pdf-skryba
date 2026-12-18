import { describe, expect, it } from "vitest";

import type { GridFacts } from "./index";
import { OUTLINED_BLOCK } from "./outlined-block";

/** 38-SOP p3 as measured: one column, four rows (one per paragraph of the border), outline drawn, six lines of text. */
const BOX: GridFacts = {
  drawnColumns: 1,
  rows: 4,
  contentColumns: 1,
  blankFieldShare: 0,
  fields: 0,
  images: 0,
  ruledBoundaries: 2,
  closedRows: 4,
  rowsWithText: 4,
  mostLinesInARow: 2,
  outlined: true,
  textLines: 6,
  titleRowFilled: false,
};

describe("family « outlined block »", () => {
  it("frames a one-column region drawn as one box around two lines or more", () => {
    // FAILS WITH (17/12/2026): Error: Cannot find module './outlined-block' — no family yet.
    expect(OUTLINED_BLOCK.applies(BOX)).toBe(true);
    expect(OUTLINED_BLOCK.decision).toBe("framed");
  });

  it("abstains on a heading bar (one line), an open outline, two columns, a picture", () => {
    expect(OUTLINED_BLOCK.applies({ ...BOX, rows: 1, textLines: 1 })).toBe(false);
    expect(OUTLINED_BLOCK.applies({ ...BOX, outlined: false })).toBe(false);
    expect(OUTLINED_BLOCK.applies({ ...BOX, contentColumns: 2 })).toBe(false);
    expect(OUTLINED_BLOCK.applies({ ...BOX, images: 1 })).toBe(false);
  });
});
