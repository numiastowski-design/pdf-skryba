/** A ruled table whose rows are lower than their text is placed by the glyphs' ink (family « rows lower than their
 *  text », `../families/rows-lower-than-text.ts`, 17/12/2026, 55-PA p16). */
import { describe, expect, it } from "vitest";

import { assignByInkWhenLow } from "./ink-rows";

/** 55-PA p16: rows 13 pt high, an 11 pt text whose baseline sits 3.7 pt above each row's foot. */
const rows = [100, 87, 74, 61, 48];
const grid = { colBoundaries: [0, 100, 200], rowBoundaries: rows };
const glyphs = rows.slice(1).flatMap((foot, row) => [
  { text: `L${row}`, x: 10, y: foot + 3.7, width: 20, height: 11 },
  { text: `${row}`, x: 110, y: foot + 3.7, width: 10, height: 11 },
]);
const allRuled = { ruledBoundaries: 5, closedRows: 0, outlined: false };

describe("assignByInkWhenLow", () => {
  it("every boundary ruled, glyph boxes over their row's top by 1.7 pt (0.15 of 11): placed by the ink", () => {
    // FAILS WITH (17/12/2026): Cannot find module './ink-rows' — 6 glyphs ambiguous, the table published as paragraphs.
    const { ambiguous, cells } = assignByInkWhenLow(glyphs, grid, undefined, allRuled);
    expect(ambiguous).toEqual([]);
    expect(cells.map((row) => row.map((cell) => cell.map((glyph) => glyph.text).join("")))).toEqual([
      ["L0", "0"],
      ["L1", "1"],
      ["L2", "2"],
      ["L3", "3"],
    ]);
    // The glyphs come back as they were, their full size.
    expect(cells[0]![0]![0]).toBe(glyphs[0]);
  });

  it("a boundary no rule draws: the boxes decide, the table is refused", () => {
    // Six: the first row's glyphs pass the grid's top, which no band lies above.
    expect(
      assignByInkWhenLow(glyphs, grid, undefined, { ruledBoundaries: 4, closedRows: 0, outlined: false }).ambiguous,
    ).toHaveLength(6);
    expect(assignByInkWhenLow(glyphs, grid, undefined, undefined).ambiguous).toHaveLength(6);
  });

  it("a glyph over its row's top by more than a quarter of its size: the boxes decide", () => {
    const high = glyphs.map((glyph) => ({ ...glyph, y: glyph.y + 2 }));
    expect(assignByInkWhenLow(high, grid, undefined, allRuled).ambiguous.length).toBeGreaterThan(0);
  });

  it("two rows of text only: the boxes decide", () => {
    const two = glyphs.slice(0, 4);
    expect(assignByInkWhenLow(two, grid, undefined, allRuled).ambiguous).toHaveLength(2);
  });
});
