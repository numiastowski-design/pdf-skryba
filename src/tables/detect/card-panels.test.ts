import { describe, expect, it } from "vitest";

import { cardGridsOf, tableGridOf } from "./card-panels";

// dgf-587c284cc386 p1 as measured (17/12/2026): six grey fills, three by two; each opens on a 26 pt number, body 9.5 pt.
const grey = "#f4f6fb";
const fills = [
  { color: grey, xMin: 45, xMax: 205, yMin: 383, yMax: 510 },
  { color: grey, xMin: 217, xMax: 378, yMin: 383, yMax: 510 },
  { color: grey, xMin: 389, xMax: 550, yMin: 383, yMax: 510 },
  { color: grey, xMin: 45, xMax: 205, yMin: 260, yMax: 372 },
  { color: grey, xMin: 217, xMax: 378, yMin: 260, yMax: 372 },
  { color: grey, xMin: 389, xMax: 550, yMin: 260, yMax: 372 },
];
const card = (
  x: number,
  y: number,
  number: string,
): { text: string; x: number; y: number; width: number; height: number }[] => [
  { text: number, x, y, width: 50, height: 26 },
  { text: "a sentence", x, y: y - 18, width: 100, height: 9.5 },
];
const fragments = [
  ...card(56, 480, "63 sur 99"),
  ...card(228, 480, "244"),
  ...card(400, 480, "70 %"),
  ...card(56, 342, "16"),
  ...card(228, 342, "42 sur 63"),
  ...card(400, 342, "241"),
  { text: "Body text above the cards", x: 45, y: 600, width: 300, height: 9.5 },
];

describe("card panels: fills of one colour in a grid, measured", () => {
  it("dgf p1: one grid of 2 × 3, its facts", () => {
    // FAILS WITH (17/12/2026): Cannot find module './card-panels' — the detector read no fill with curves.
    const [grid, ...rest] = cardGridsOf(fills, fragments, 9.5, 2);
    expect(rest).toEqual([]);
    expect(grid!.panels.map((row) => row.map((panel) => panel.left))).toEqual([
      [45, 217, 389],
      [45, 217, 389],
    ]);
    expect(grid!.facts).toMatchObject({
      rows: 2,
      columns: 3,
      spreadPt: 1,
      columnGapPt: 11,
      rowGapPt: 11,
      textOutsidePanels: 0,
      opensOnNumber: true,
    });
    expect(grid!.facts.numberSizeRatio).toBeCloseTo(26 / 9.5);
  });

  it("the table grid: boundaries in the middle of the whites", () => {
    const [grid] = cardGridsOf(fills, fragments, 9.5, 2);
    expect(tableGridOf(grid!.panels)).toEqual({
      colBoundaries: [45, 211, 383.5, 550],
      rowBoundaries: [510, 377.5, 260],
    });
  });

  it("no grid: a colour of fewer than four panels, an empty fill, rows out of line", () => {
    expect(cardGridsOf(fills.slice(0, 3), fragments, 9.5, 2)).toEqual([]);
    expect(cardGridsOf(fills, fragments.slice(0, 6), 9.5, 2)).toEqual([]);
    const shifted = fills.map((fill, at) => (at >= 3 ? { ...fill, xMin: fill.xMin + 5, xMax: fill.xMax + 5 } : fill));
    expect(cardGridsOf(shifted, fragments, 9.5, 2)).toEqual([]);
  });

  it("a word between the panels is counted outside them", () => {
    const [grid] = cardGridsOf(fills, [...fragments, { text: "x", x: 207, y: 450, width: 6, height: 9.5 }], 9.5, 2);
    expect(grid!.facts.textOutsidePanels).toBe(1);
  });
});
