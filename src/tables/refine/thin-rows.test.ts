/** A strip read as a row of its own goes into its neighbour (family « thin empty rows »,
 *  `../families/thin-empty-rows.ts`, 17/12/2026). */
import { describe, expect, it } from "vitest";

import { withoutThinEmptyRows } from "./thin-rows";

const glyph = (text: string, x: number, y: number) => ({ text, x, y, width: 20, height: 10 });

describe("withoutThinEmptyRows", () => {
  it("a 3 pt strip between two rows of 10 pt text goes into the row above (49 p11, before « Part de la collectivité »)", () => {
    // FAILS WITH (17/12/2026): Cannot find module './thin-rows' — the strip was published as an invented empty row.
    const grid = { colBoundaries: [0, 100, 200], rowBoundaries: [100, 85, 82, 67] };
    const fragments = [glyph("Tarifs", 10, 88), glyph("Part", 10, 70)];
    expect(withoutThinEmptyRows(grid, fragments, []).rowBoundaries).toEqual([100, 82, 67]);
  });

  it("a thin row whose top is a drawn rule goes into the row below: the rule stays the boundary (07-gba p9)", () => {
    // FAILS WITH (17/12/2026, the strip merged into the row above): expected [ 100, 82, 67 ] to deeply equal [ 100,
    // 85, 67 ] — the rule under « # Anglophone » dropped, the two rows read as one.
    const grid = { colBoundaries: [0, 100], rowBoundaries: [100, 85, 82, 67] };
    const rule = { orientation: "horizontal" as const, y: 85, xMin: 0, xMax: 100, thickness: 0.5 };
    const fragments = [glyph("a", 10, 88), glyph("b", 10, 70)];
    expect(withoutThinEmptyRows(grid, fragments, [rule]).rowBoundaries).toEqual([100, 85, 67]);
  });

  it("a thin first row goes into the row below", () => {
    const grid = { colBoundaries: [0, 100], rowBoundaries: [100, 96, 81, 66] };
    const fragments = [glyph("a", 10, 84), glyph("b", 10, 69)];
    expect(withoutThinEmptyRows(grid, fragments, []).rowBoundaries).toEqual([100, 81, 66]);
  });

  it("an empty row a line of the text fits in stays (55 p19: 7.44 pt for a 9 pt text, 0.83)", () => {
    const grid = { colBoundaries: [0, 100], rowBoundaries: [100, 85, 76.7, 61.7] };
    const fragments = [glyph("a", 10, 88), glyph("b", 10, 64)];
    expect(withoutThinEmptyRows(grid, fragments, []).rowBoundaries).toEqual([100, 85, 76.7, 61.7]);
  });

  it("a thin row holding a glyph stays", () => {
    const grid = { colBoundaries: [0, 100], rowBoundaries: [100, 85, 82, 67] };
    const fragments = [glyph("a", 10, 88), { ...glyph("•", 10, 83), height: 2 }, glyph("b", 10, 70)];
    expect(withoutThinEmptyRows(grid, fragments, []).rowBoundaries).toEqual([100, 85, 82, 67]);
  });
});
