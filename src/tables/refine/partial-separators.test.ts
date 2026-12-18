import { describe, expect, it } from "vitest";

import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { withPartialSeparators } from "./partial-separators";

const word = (text: string, x: number, width: number, y: number, height = 12): Fragment => ({
  text,
  x,
  y,
  width,
  height,
});
const v = (x: number, yMin: number, yMax: number, thickness = 0.48): ClassifiedLine => ({
  orientation: "vertical",
  x,
  yMin,
  yMax,
  thickness,
});

// 18 p16, table 3.5: two title rows across the table, then a header row and a value row in three columns. The two
// column separators run only under the title rows (365.7..413.7, 54 % of the height): the vote leaves them out.
const grid: TableGrid = {
  rowBoundaries: [454.4, 434.0, 413.7, 385.6, 365.7],
  colBoundaries: [36.3, 971.8],
};
const words = [
  word("3.5 Complexité", 39.7, 84.8, 443.1),
  word("3.5.1 Pages pertinentes traitées et communiquées en formats", 39.7, 349.3, 422.7),
  word("papier et document électronique", 392.7, 185.3, 422.7),
  word("Nombre de pages traitées", 118.7, 146.8, 402.4),
  word("Nombre de pages", 453.6, 100.7, 402.4),
  word("communiquées", 459.9, 88.1, 388.6),
  word("Nombre de demandes", 753.2, 125.3, 402.4),
  word("832", 182.1, 20.2, 374.2),
  word("404", 494.0, 20.2, 374.2),
  word("5", 812.5, 6.7, 374.2),
];
const h = (y: number, xMin: number, xMax: number): ClassifiedLine => ({
  orientation: "horizontal",
  y,
  xMin,
  xMax,
  thickness: 0.48,
});
const borders = [
  v(36.3, 365.7, 454.4),
  v(971.8, 365.7, 454.4),
  ...[454.4, 434.0, 413.7, 385.6, 365.7].map((y) => h(y, 36.5, 971.6)),
];

describe("withPartialSeparators (18 p16, table 3.5)", () => {
  it("🔴 a rule from row boundary to row boundary, text on both sides in every row it runs, no text across: a column", () => {
    // FAILS WITH (16/12/2026): Cannot find module './partial-separators' — no such stage yet; the table was published as
    // three paragraphs (« Nombre de pages traitées Nombre de pages Nombre de demandes communiquées »).
    const refined = withPartialSeparators(grid, [...borders, v(348.0, 365.9, 413.5), v(660.0, 365.9, 413.5)], words);
    expect(refined.colBoundaries).toEqual([36.3, 348.0, 660.0, 971.8]);
    expect(refined.rowBoundaries).toEqual(grid.rowBoundaries);
  });

  it("a rule with an empty side in a row it runs is no column (a gauge mark)", () => {
    const refined = withPartialSeparators(grid, [...borders, v(900.0, 365.9, 413.5)], words);
    expect(refined.colBoundaries).toEqual([36.3, 971.8]);
  });

  it("a rule that text crosses is no column", () => {
    const refined = withPartialSeparators(grid, [...borders, v(500.0, 365.9, 413.5)], words);
    expect(refined.colBoundaries).toEqual([36.3, 971.8]);
  });

  it("a rule whose end falls between two row boundaries is no column", () => {
    const refined = withPartialSeparators(grid, [...borders, v(348.0, 365.9, 400.0), v(660.0, 365.9, 400.0)], words);
    expect(refined.colBoundaries).toEqual([36.3, 971.8]);
  });

  it("a fill's side is no column", () => {
    const refined = withPartialSeparators(grid, [...borders, v(348.0, 365.9, 413.5, 13.8)], words);
    expect(refined.colBoundaries).toEqual([36.3, 971.8]);
  });

  it("a separator of a table nested inside the grid is no column of the grid (sample_2653 p1)", () => {
    // The nested table's rules stop 8 pt inside the grid's borders.
    // FAILS WITH (16/12/2026), without the guard: expected [ 36.3, 348, 660, 971.8 ] to deeply equal [ 36.3, 971.8 ]
    const nested = [
      v(36.3, 365.7, 454.4),
      v(971.8, 365.7, 454.4),
      ...[454.4, 434.0, 365.7].map((y) => h(y, 36.5, 971.6)),
      ...[413.7, 385.6].map((y) => h(y, 44.5, 963.6)),
      v(348.0, 385.8, 413.5),
      v(660.0, 385.8, 413.5),
    ];
    const nestedGrid = { ...grid, rowBoundaries: [454.4, 434.0, 413.7, 385.6, 365.7] };
    expect(withPartialSeparators(nestedGrid, nested, words).colBoundaries).toEqual([36.3, 971.8]);
  });

  it("🔴 a rule from the grid's border to a new separator opens a row on that side (10-lpc p31)", () => {
    // FAILS WITH (16/12/2026): expected [ 454.4, 434, 413.7, 385.6, 365.7 ] to deeply equal [ Array(6) ]
    const refined = withPartialSeparators(
      grid,
      [...borders, v(348.0, 365.9, 413.5), v(660.0, 365.9, 413.5), h(400.0, 36.5, 348.0)],
      words,
    );
    expect(refined.rowBoundaries).toEqual([454.4, 434.0, 413.7, 400.0, 385.6, 365.7]);
  });

  // 49-GrandSoissons p24: a label beside two ruled cells. The rule at 255.4 runs right of the separator only.
  const spanning = {
    grid: { rowBoundaries: [294.9, 275.0, 255.4, 235.7], colBoundaries: [42.6, 326.0, 552.2] },
    lines: [
      v(42.6, 235.7, 294.9),
      v(326.0, 235.7, 294.9),
      v(552.2, 235.7, 294.9),
      v(226.8, 235.7, 274.9),
      ...[294.9, 275.0, 235.7].map((y) => h(y, 42.6, 552.2)),
      h(255.4, 226.9, 552.2),
    ],
    words: [
      word("Encours de la dette", 45.2, 255.1, 281.7, 10),
      word("Montant remboursé", 45.2, 167.8, 252.2, 10),
      word("en capital", 229.6, 38.5, 262.0, 10),
      word("en intérêts", 229.6, 41.3, 242.4, 10),
    ],
  };

  it("🔴 a label spanning the rows its side leaves unruled counts for them all", () => {
    // FAILS WITH (18/12/2026): expected [ 42.6, 326, 552.2 ] to deeply equal [ 42.6, 226.8, 326, 552.2 ]
    const refined = withPartialSeparators(spanning.grid, spanning.lines, spanning.words);
    expect(refined.colBoundaries).toEqual([42.6, 226.8, 326.0, 552.2]);
  });

  it("the same label beside two rows ruled on BOTH sides leaves one of them empty: no column", () => {
    const refined = withPartialSeparators(spanning.grid, [...spanning.lines, h(255.4, 42.6, 226.7)], spanning.words);
    expect(refined.colBoundaries).toEqual([42.6, 326.0, 552.2]);
  });
});
