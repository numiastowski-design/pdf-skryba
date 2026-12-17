import { describe, expect, it } from "vitest";

import type { CellRect, ClassifiedLine } from "doc-ir/internal";
import { rowRulingOf } from "./row-ruling";

const grid = { rowBoundaries: [300, 280, 260, 240], colBoundaries: [100, 400] };
const rule = (y: number, xMin = 100, xMax = 400, thickness = 0.48): ClassifiedLine => ({
  orientation: "horizontal",
  y,
  xMin,
  xMax,
  thickness,
});
const box = (yTop: number, yBottom: number): CellRect => ({ xLeft: 100, xRight: 400, yTop, yBottom });

describe("row ruling of a grid", () => {
  it("counts the boundaries a thin rule crosses and the rows drawn as closed boxes", () => {
    // FAILS WITH (16/12/2026): Cannot find module './row-ruling'.
    const lines = [rule(300), rule(280.5, 100, 250), rule(280.5, 249, 400), rule(260), rule(240)];
    expect(rowRulingOf(grid, lines, [box(300, 280), box(280, 260), box(260, 240)])).toStrictEqual({
      ruledBoundaries: 4,
      closedRows: 3,
      outlined: false,
    });
  });

  it("leaves out a thick rule, a rule short of the width, a box off the grid", () => {
    const lines = [rule(300, 100, 400, 3), rule(280, 150, 400), rule(260), rule(240)];
    // A box that spans two rows, a box narrower than the grid.
    const boxes = [box(300, 260), { xLeft: 100, xRight: 300, yTop: 260, yBottom: 240 }];
    expect(rowRulingOf(grid, lines, boxes)).toStrictEqual({ ruledBoundaries: 2, closedRows: 0, outlined: false });
  });

  it("says the grid is outlined when its top, bottom and both sides are drawn and no boundary inside is ruled", () => {
    // 38-SOP p3: a Word paragraph border around four paragraphs, painted one box per paragraph.
    const side = (x: number, yMin = 240, yMax = 300): ClassifiedLine => ({
      orientation: "vertical",
      x,
      yMin,
      yMax,
      thickness: 1,
    });
    const outline = [rule(300), rule(240), side(100), side(400)];
    const parts = [box(300, 280), box(280, 260), box(260, 240)];
    // FAILS WITH (17/12/2026): AssertionError: expected { ruledBoundaries: 2, closedRows: 3 } to strictly equal
    // { ruledBoundaries: 2, …(2) } — nothing told one box drawn around the region.
    expect(rowRulingOf(grid, outline, parts)).toStrictEqual({ ruledBoundaries: 2, closedRows: 3, outlined: true });
    // A rule inside: rows of a table. A side drawn over half the height: an open box.
    expect(rowRulingOf(grid, [...outline, rule(260)], parts).outlined).toBe(false);
    expect(rowRulingOf(grid, [rule(300), rule(240), side(100), side(400, 270, 300)], parts).outlined).toBe(false);
  });
});
