import { describe, expect, it } from "vitest";

import type { Fragment, TableGrid } from "./geometry";
import { withHeaderRowAbove } from "./header-above-grid";

const word = (text: string, x: number, width: number, y: number, height = 12): Fragment => ({
  text,
  x,
  y,
  width,
  height,
});

// 07-gba p7: a Word banded table, its header row has no fill and no rule above; one rule under it (567.2).
const grid: TableGrid = {
  rowBoundaries: [567.2, 542.0, 516.9, 449.8],
  colBoundaries: [72.0, 192.6, 323.6, 453.7, 540.1],
};
const body = [
  word("Release Date", 72.0, 72.5, 552.7),
  word("April 2023", 192.6, 51.8, 552.7),
  word("March 2024", 323.6, 60.7, 552.7),
  word("July 2023", 453.6, 47.1, 552.7),
  word("model", 72.0, 34.9, 527.7),
  word("GPT4", 192.6, 27.6, 527.7),
  word("GPT4", 323.6, 27.6, 527.7),
  word("Llama 3", 453.6, 40.8, 527.7),
];
const header = [
  word("Category", 72.0, 49.5, 578.5),
  word("Azure Open AI", 192.6, 76.6, 578.5),
  word("Copilot AI", 323.6, 53.7, 578.5),
  word("Private AI", 453.6, 51.8, 578.5),
];
const paragraphAbove = [word("French is advisable.", 72.0, 140.0, 604.0)];

describe("withHeaderRowAbove (doc 07-gba p7)", () => {
  it("takes the line just above the top rule as a first row when each word sits in one column and every column has one", () => {
    const extended = withHeaderRowAbove(grid, [...body, ...header, ...paragraphAbove]);
    expect(extended.rowBoundaries.slice(1)).toEqual(grid.rowBoundaries);
    expect(extended.rowBoundaries[0]).toBeGreaterThan(590.5);
    expect(extended.rowBoundaries[0]).toBeLessThan(604.0);
    expect(extended.colBoundaries).toEqual(grid.colBoundaries);
  });

  it("leaves a caption that crosses a column boundary outside", () => {
    const caption = [word("Table 1 - Generative AI Technology Selection", 72.0, 300.0, 578.5)];
    expect(withHeaderRowAbove(grid, [...body, ...caption])).toEqual(grid);
  });

  it("leaves a line that fills only some of the columns outside", () => {
    const partial = header.slice(0, 2);
    expect(withHeaderRowAbove(grid, [...body, ...partial])).toEqual(grid);
  });

  it("leaves a line farther above the table than its first row is tall outside", () => {
    const far = header.map((fragment) => ({ ...fragment, y: fragment.y + 20 }));
    expect(withHeaderRowAbove(grid, [...body, ...far])).toEqual(grid);
  });

  it("takes a header set on two lines (16 p5: « Bonnes » over « réponses »)", () => {
    const twoLines = [
      word("Semaine", 72.0, 45.0, 578.5),
      word("Bonnes", 192.6, 38.0, 591.5),
      word("réponses", 192.6, 48.0, 578.5),
      word("Copilot AI", 323.6, 53.7, 578.5),
      word("Private AI", 453.6, 51.8, 578.5),
    ];
    const extended = withHeaderRowAbove(grid, [...body, ...twoLines, ...paragraphAbove.map((f) => ({ ...f, y: 620 }))]);
    expect(extended.rowBoundaries[0]).toBeGreaterThan(603.5);
    expect(extended.rowBoundaries[0]).toBeLessThan(620.0);
  });

  it("leaves a band with no text in some column alone (05 p10)", () => {
    const emptyColumn = body.filter((fragment) => fragment.x < 450);
    expect(withHeaderRowAbove(grid, [...emptyColumn, ...header])).toEqual(grid);
  });

  it("never reaches into another grid above (06 p112: its last row would be published twice)", () => {
    const tableAbove: TableGrid = { rowBoundaries: [620, 600, 576], colBoundaries: grid.colBoundaries };
    expect(withHeaderRowAbove(grid, [...body, ...header], [grid, tableAbove])).toEqual(grid);
  });
});
