import { describe, expect, it } from "vitest";

import { diagonalWatermarkOf, withoutDiagonalWatermark } from "./diagonal-watermark";

/** A letter of a diagonal word: a square fill of `size` pt at (x, y), in one colour. */
const letter = (x: number, y: number, size = 80, color = "#c0c0c0") => ({
  kind: "fill" as const,
  xMin: x,
  xMax: x + size,
  yMin: y,
  yMax: y + size,
  color,
});

describe("diagonal watermark: a staircase of big letters in one colour is no wall of the columns", () => {
  it("drops the nine letters of 38-SOP's « WITHDRAWN » and keeps a rule", () => {
    // The nine letter fills measured on 38-SOP p7 (17/12/2026), rounded.
    const word = [
      letter(64, 193, 99),
      letter(129, 247, 59),
      letter(143, 275, 74),
      letter(186, 303, 89),
      letter(232, 349, 79),
      letter(278, 396, 82),
      letter(337, 437, 77),
      letter(363, 493, 99),
      letter(428, 545, 89),
    ];
    const rule = { kind: "fill" as const, xMin: 56.7, xMax: 181, yMin: 410.8, yMax: 411.7 };
    // FAILS WITH (17/12/2026): Cannot find module './diagonal-watermark' — no such family; the nine letters blocked the
    // contacts' gutter.
    expect(withoutDiagonalWatermark([...word, rule])).toEqual([rule]);
  });

  it("keeps four rising squares (06-sshrcs p60, a chart's discs) and a level row of big letters", () => {
    const chart = [
      letter(70, 467, 85, "#595959"),
      letter(96, 473, 79, "#595959"),
      letter(124, 482, 64, "#595959"),
      letter(158, 496, 51, "#595959"),
    ];
    const title = [0, 1, 2, 3, 4, 5, 6].map((index) => letter(60 + index * 70, 600, 60));
    expect(withoutDiagonalWatermark(chart)).toEqual(chart);
    expect(withoutDiagonalWatermark(title)).toEqual(title);
  });

  it("keeps a staircase whose letters are not of one colour", () => {
    const colours = ["#111111", "#222222", "#333333", "#444444", "#555555", "#666666"];
    const steps = colours.map((color, index) => letter(60 + index * 50, 200 + index * 50, 80, color));
    expect(withoutDiagonalWatermark(steps)).toEqual(steps);
  });
});

describe("diagonalWatermarkOf: the letters handed to whoever reads the word", () => {
  const word = [0, 1, 2, 3, 4, 5, 6].map((index) => letter(60 + index * 50, 200 + index * 50));

  it("gives every letter of the one watermark of the page", () => {
    expect(new Set(diagonalWatermarkOf(word))).toEqual(new Set(word));
  });

  it("gives none when its colour paints another big shape (a letter left out of the staircase), or with two words", () => {
    expect(diagonalWatermarkOf([...word, letter(500, 60)])).toBeUndefined();
    const other = word.map((mark) => ({ ...mark, yMin: mark.yMin - 150, yMax: mark.yMax - 150, color: "#ff0000" }));
    expect(diagonalWatermarkOf([...word, ...other])).toBeUndefined();
    expect(diagonalWatermarkOf([])).toBeUndefined();
  });
});
