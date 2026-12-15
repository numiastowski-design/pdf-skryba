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
const vertical = (x: number, yMin: number, yMax: number): ClassifiedLine => ({
  orientation: "vertical",
  x,
  yMin,
  yMax,
  thickness: 0.48,
});
const fragment = (x: number, y: number, text: string): Fragment => ({ x, y, width: 10, height: 8, text });

// The geometry of 06 p9, cut short: a left table 65-288 ruled at 468/438/418, a right one 324-544 ruled at
// 468/438/408, the gutter 288-324 crossed by nothing; each table closed at the gutter by its own vertical, drawn cell by
// cell (06 p9: 288.05 and 324.05, one piece per row).
const grid: TableGrid = { rowBoundaries: [468, 438, 418, 408], colBoundaries: [65, 234, 288, 324, 480, 544] };
const rules = [
  ...[468, 438, 418].flatMap((y) => [horizontal(y, 65, 233.5), horizontal(y, 234, 288)]),
  ...[468, 438, 408].flatMap((y) => [horizontal(y, 324, 480), horizontal(y, 480, 544)]),
  vertical(288, 438, 468),
  vertical(288, 418, 438),
  vertical(324, 438, 468),
  vertical(324, 408, 438),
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

  it("keeps the grid whole when a side is not closed at the gutter: an empty spacer column of ONE table", () => {
    // « 2024 » | spacer | « 2023 », rules drawn cell by cell, no vertical: failure value, two tables.
    const open = rules.filter((line) => line.orientation === "horizontal");
    expect(splitSideBySideGrids([grid], open, [])).toEqual([grid]);
    // One side closed is not enough.
    expect(splitSideBySideGrids([grid], [...open, vertical(288, 418, 468)], [])).toEqual([grid]);
  });

  it("keeps the grid whole when a side draws fewer than two rows (a table ruled by its verticals alone)", () => {
    expect(splitSideBySideGrids([grid], [], [])).toEqual([grid]);
  });

  it("🔴 tries the gaps further right when the first empty column is a spacer of one table", () => {
    // The left table holds an empty spacer column (100-130), its rules drawn cell by cell around it, no vertical there;
    // the real gutter (288-324) comes after it. FAILED WITH (before the fix): the grid whole, the search stopped at the
    // spacer.
    const spaced: TableGrid = { ...grid, colBoundaries: [65, 100, 130, 234, 288, 324, 480, 544] };
    const spacedRules = [
      ...[468, 438, 418].flatMap((y) => [horizontal(y, 65, 100), horizontal(y, 130, 233.5), horizontal(y, 234, 288)]),
      ...rules.filter((line) => line.orientation === "vertical" || line.xMin >= 324),
    ];
    expect(splitSideBySideGrids([spaced], spacedRules, [])).toEqual([
      { rowBoundaries: [468, 438, 418], colBoundaries: [65, 100, 130, 234, 288] },
      { rowBoundaries: [468, 438, 408], colBoundaries: [324, 480, 544] },
    ]);
  });
});
