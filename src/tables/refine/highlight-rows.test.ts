import { describe, expect, it } from "vitest";

import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import type { PaintedBox } from "../detect/hidden-repaints";
import { withoutHighlightRows } from "./highlight-rows";

// 48-Programme p6: the last row of a table, its left cell's first lines highlighted in white, line by line.
const grid: TableGrid = { rowBoundaries: [286.9, 245.3, 232.6, 71.1], colBoundaries: [69.7, 354.4, 525.9] };
const rule = (y: number, xMin = 69.6, xMax = 525.7): ClassifiedLine => ({
  orientation: "horizontal",
  y,
  xMin,
  xMax,
  thickness: 0.48,
});
const word = (x: number, width: number, y: number): Fragment => ({ text: "mots", x, y, width, height: 11 });
const fill = (xMin: number, xMax: number, yMin: number, yMax: number): PaintedBox => ({
  color: "#ffffff",
  xMin,
  xMax,
  yMin,
  yMax,
});
const borders = [rule(286.9), rule(71.1)];
const words = [word(70.8, 258.8, 247.6), word(70.8, 187.2, 235.0), word(258.2, 87.3, 235.0), word(70.8, 275.7, 222.3)];
const highlights = [fill(70.8, 329.7, 245.2, 257.9), fill(70.8, 345.4, 232.6, 245.3), fill(70.8, 346.6, 219.9, 232.6)];

describe("withoutHighlightRows (48-Programme p6)", () => {
  it("🔴 the edges of fills as wide as their line of text are no row boundaries", () => {
    // FAILS WITH (18/12/2026): Cannot find module './highlight-rows' — no such stage yet.
    expect(withoutHighlightRows([grid], highlights, words, borders)[0]!.rowBoundaries).toEqual([286.9, 71.1]);
  });

  it("a cell's shading, wider than its text, keeps its boundary", () => {
    const shading = [fill(69.9, 354.2, 245.3, 286.9), fill(69.9, 354.2, 232.6, 245.3)];
    expect(withoutHighlightRows([grid], shading, words, borders)[0]).toBe(grid);
  });

  it("a boundary a rule draws, under one column even, stays", () => {
    const ruled = [...borders, rule(245.3, 354.7), rule(232.6, 354.7)];
    expect(withoutHighlightRows([grid], highlights, words, ruled)[0]).toBe(grid);
  });

  it("a grid drawn by fills alone keeps its rows", () => {
    expect(withoutHighlightRows([grid], highlights, words, [])[0]).toBe(grid);
  });
});
