import { describe, expect, it } from "vitest";

import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { splitSideBySideGrids } from "./side-by-side-grids";

const horizontal = (y: number, xMin: number, xMax: number): ClassifiedLine => ({
  orientation: "horizontal",
  y,
  xMin,
  xMax,
  thickness: 0.48,
});
const fragment = (x: number, y: number, text: string): Fragment => ({ x, y, width: 10, height: 8, text });

// The geometry of 06 p9, cut short: a left table 65-288 ruled at 468/438/418, a right one 324-544 ruled at
// 468/438/408, the gutter 288-324 crossed by nothing.
const grid: TableGrid = { rowBoundaries: [468, 438, 418, 408], colBoundaries: [65, 234, 288, 324, 480, 544] };
const rules = [
  ...[468, 438, 418].flatMap((y) => [horizontal(y, 65, 233.5), horizontal(y, 234, 288)]),
  ...[468, 438, 408].flatMap((y) => [horizontal(y, 324, 480), horizontal(y, 480, 544)]),
];

describe("splitSideBySideGrids: two ruled tables side by side are two tables", () => {
  it("splits at the column no rule crosses and no text fills, each side with its own rows", () => {
    // Failure value: the grid whole, 4 rows pooled and the gutter a column.
    expect(splitSideBySideGrids([grid], rules, [fragment(70, 450, "Education")])).toEqual([
      { rowBoundaries: [468, 438, 418], colBoundaries: [65, 234, 288] },
      { rowBoundaries: [468, 438, 408], colBoundaries: [324, 480, 544] },
    ]);
  });

  it("keeps the grid whole when a rule crosses the gutter", () => {
    expect(splitSideBySideGrids([grid], [...rules, horizontal(468, 288, 324)], [])).toEqual([grid]);
  });

  it("keeps the grid whole when text stands in the gutter", () => {
    expect(splitSideBySideGrids([grid], rules, [fragment(300, 450, "x")])).toEqual([grid]);
  });

  it("keeps the grid whole when a side draws fewer than two rows (a table ruled by its verticals alone)", () => {
    expect(splitSideBySideGrids([grid], [], [])).toEqual([grid]);
  });
});
