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
    });
  });

  it("leaves out a thick rule, a rule short of the width, a box off the grid", () => {
    const lines = [rule(300, 100, 400, 3), rule(280, 150, 400), rule(260), rule(240)];
    // A box that spans two rows, a box narrower than the grid.
    const boxes = [box(300, 260), { xLeft: 100, xRight: 300, yTop: 260, yBottom: 240 }];
    expect(rowRulingOf(grid, lines, boxes)).toStrictEqual({ ruledBoundaries: 2, closedRows: 0 });
  });
});
