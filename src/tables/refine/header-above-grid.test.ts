import { describe, expect, it } from "vitest";

import type { Fragment, TableGrid } from "../../layout/geometry";
import { withHeaderRowAbove, withRowBelow } from "./header-above-grid";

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

describe("withRowBelow (doc osfi p10: a white row under the last grey band, with no border below)", () => {
  const cols = [72.0, 153.1, 479.0, 557.9];
  const banded: TableGrid = { rowBoundaries: [441.3, 385.8, 320.7, 264.4], colBoundaries: cols };
  const inside = [
    word("PAS", 78.0, 20, 425.0),
    word("Permet", 159.1, 200, 425.0),
    word("Eau PAS MER", 485.0, 60, 425.0),
    word("Guillemets", 78.0, 66, 368.6),
    word("Permettent", 159.1, 200, 368.6),
    word("Objectifs", 485.0, 60, 368.6),
    word("Parenthèses", 78.0, 63, 304.4),
    word("Permettent", 159.1, 200, 304.4),
    word("Qualité ET", 485.0, 60, 304.4),
  ];
  const trailing = [
    word("Astérisque *", 78.0, 61.5, 248.1),
    word("Permet d'obtenir des résultats", 159.1, 300, 248.1, 10),
    word("Financ*", 485.0, 40, 248.1),
    word("mot-clé. Vous pouvez utiliser", 159.1, 300, 236.0, 10),
    word("seulement quand il est placé", 159.1, 260, 224.0, 10),
  ];
  const note = [word("Remarque : Ces mots spéciaux sont sensibles à la casse", 72.0, 430, 152.3)];

  it("takes the lines just under the last rule as a last row when each word sits in one column and all are filled", () => {
    const extended = withRowBelow(banded, [...inside, ...trailing, ...note]);
    expect(extended.rowBoundaries.slice(0, -1)).toEqual(banded.rowBoundaries);
    expect(extended.rowBoundaries.at(-1)).toBeLessThan(224.0);
    expect(extended.rowBoundaries.at(-1)).toBeGreaterThan(163.3);
  });

  it("leaves a paragraph under the table outside", () => {
    expect(withRowBelow(banded, [...inside, ...note])).toEqual(banded);
  });
});
