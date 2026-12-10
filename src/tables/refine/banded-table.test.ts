import { describe, expect, it } from "vitest";

import { findBandedTables } from "./banded-table";
import type { Fragment } from "../../layout/geometry";
import type { PaintedBox } from "../../layout/hidden-repaints";

const GREY = "0.8";
const box = (xMin: number, xMax: number, yMin: number, yMax: number, color = GREY): PaintedBox => ({
  color,
  xMin,
  xMax,
  yMin,
  yMax,
});
const word = (text: string, x: number, width: number, y: number, height = 11): Fragment => ({
  text,
  x,
  y,
  width,
  height,
});

// 16 p5: a Word table whose grey rows are seven cell fills laid edge to edge; the white rows paint nothing.
const COLS16 = [72.0, 175.6, 234.0, 292.6, 364.6, 423.8, 509.6, 581.6];
const band16 = (yMin: number, yMax: number): PaintedBox[] =>
  COLS16.slice(1).map((right, column) => box(COLS16[column]!, right, yMin, yMax));
/** The inner text areas Word also paints, padded: they do not touch each other. */
const textAreas16 = (yMin: number, yMax: number): PaintedBox[] =>
  COLS16.slice(1).map((right, column) => box(COLS16[column]! + 5.4, right - 5.4, yMin + 1.6, yMax));
const row16 = (label: string, y: number): Fragment[] => [
  word(label, 77.4, 80, y),
  ...COLS16.slice(2).map((right, column) => word(String(column), right - 20, 12, y)),
];
const fills16 = [
  ...band16(251.1, 266.1),
  ...textAreas16(251.1, 266.1),
  ...band16(221.1, 236.1),
  ...band16(179.2, 206.1),
];
const text16 = [
  ...row16("Toutes les semaines", 255.7),
  ...row16("Du 2 au 5 sept.", 240.7),
  ...row16("Du 6 au 12 sept.", 225.7),
  ...row16("Du 13 au 19 sept.", 210.7),
  ...row16("Du 20 au 26 sept. et", 195.7),
  word("du 7 au 11 oct.", 77.4, 70, 182.3),
];

describe("findBandedTables (doc 16 p5)", () => {
  it("joins grey rows of the same columns through the white rows between them", () => {
    const [table, ...rest] = findBandedTables(fills16, text16);
    const grid = table?.grid;
    expect(rest).toEqual([]);
    expect(grid?.colBoundaries).toEqual(COLS16);
    expect(grid?.rowBoundaries).toEqual([266.1, 251.1, 236.1, 221.1, 206.1, 179.2]);
  });

  it("abstains when a word of a white row crosses a column boundary (a paragraph between two shaded boxes)", () => {
    const crossing = [...text16, word("a sentence running over two columns", 100, 120, 210.7)];
    expect(findBandedTables(fills16, crossing)).toEqual([]);
  });

  it("abstains when a white row holds no text", () => {
    const silent = text16.filter((fragment) => Math.abs(fragment.y - 240.7) > 1);
    expect(findBandedTables(fills16, silent)).toEqual([]);
  });

  it("abstains on one grey row alone", () => {
    expect(findBandedTables(band16(251.1, 266.1), row16("Toutes les semaines", 255.7))).toEqual([]);
  });

  it("abstains when the grey rows do not share their columns", () => {
    const shifted = [
      ...band16(251.1, 266.1),
      ...band16(221.1, 236.1).map((fill) => ({ ...fill, xMin: fill.xMin + 30 })),
    ];
    expect(findBandedTables(shifted, text16)).toEqual([]);
  });
});

// osfi p10: three columns; each grey row is one fill per cell, with 6 pt padding strips and 0.7 pt rules painted as
// pieces on top of it.
const COLSO = [72.0, 153.1, 479.0, 557.9];
const bandO = (yMin: number, yMax: number): PaintedBox[] => [
  ...COLSO.slice(1).map((right, column) => box(COLSO[column]!, right, yMin, yMax, "0.96")),
  box(72.0, 153.1, yMax - 5.9, yMax - 0.6, "0.96"),
  box(153.1, 154.6, yMax - 5.9, yMax - 0.6, "0.96"),
  box(154.6, 479.0, yMax - 5.9, yMax - 0.6, "0.96"),
  box(479.0, 480.5, yMax - 5.9, yMax - 0.6, "0.96"),
  box(480.5, 557.9, yMax - 5.9, yMax - 0.6, "0.96"),
  box(72.0, 557.9, yMax - 0.6, yMax + 0.8, "0.87"),
  box(72.0, 557.9, yMin - 0.7, yMin, "0.87"),
];
const rowO = (label: string, y: number, example: string): Fragment[] => [
  word(label, 78.0, 30, y),
  word("Permet d'obtenir des résultats", 159.1, 300, y, 10),
  word(example, 485.0, 50, y),
];
const fillsO = [...bandO(498.3, 553.9), ...bandO(385.8, 441.3)];
const textO = [...rowO("ET", 537.5, "Eau ET air"), ...rowO("OU", 481.3, "Eau OU Air"), ...rowO("PAS", 425.0, "Eau")];

describe("findBandedTables (doc osfi p10)", () => {
  it("reads the columns on the cell fills and leaves the padding strips and rules out", () => {
    const grid = findBandedTables(fillsO, textO)[0]?.grid;
    expect(grid?.colBoundaries).toEqual([72.0, 153.1, 479.0, 557.9]);
    expect(grid?.rowBoundaries).toEqual([553.9, 498.3, 441.3, 385.8]);
  });
});

describe("findBandedTables: a table shaded all over is no banded table", () => {
  it("abstains on grey rows that touch each other, with no white row (the vector grid reads them)", () => {
    const touching = [...band16(251.1, 266.1), ...band16(236.1, 251.1)];
    expect(findBandedTables(touching, text16)).toEqual([]);
  });
});

describe("findBandedTables: rule pieces in the chain are no columns (doc 12-orn p101)", () => {
  it("drops a boundary closer than 2 pt to the previous one", () => {
    const withRules = [251.1, 221.1].flatMap((yMin) => [
      box(72.0, 72.5, yMin, yMin + 15),
      box(72.5, 175.6, yMin, yMin + 15),
      box(175.6, 176.1, yMin, yMin + 15),
      ...COLS16.slice(2).map((right, column) =>
        box(COLS16[column + 1]! + (column === 0 ? 0.5 : 0), right, yMin, yMin + 15),
      ),
    ]);
    expect(
      findBandedTables(
        withRules,
        text16.filter((f) => f.y > 220),
      )[0]?.grid.colBoundaries,
    ).toEqual(COLS16);
  });
});

describe("findBandedTables: a white row holds one row, like the grey ones (doc 05 p7)", () => {
  it("abstains on a gap far taller than the grey rows", () => {
    const fills = [...band16(251.1, 266.1), ...band16(160.0, 175.0)];
    const text = [
      ...row16("Toutes les semaines", 255.7),
      ...row16("a", 225.7),
      ...row16("b", 195.7),
      ...row16("c", 164.6),
    ];
    expect(findBandedTables(fills, text)).toEqual([]);
  });
});

describe("findBandedTables: bounded against a hostile page (review 10/12/2026)", () => {
  it("past MAX_BAND_FILLS fills, the page abstains instead of comparing every pair", async () => {
    const { MAX_BAND_FILLS } = await import("./banded-table");
    const specks = Array.from({ length: MAX_BAND_FILLS }, (_, i) => box(600 + (i % 50), 601 + (i % 50), i, i + 0.5));
    // Failure value: the 16 p5 table, found among the specks.
    expect(findBandedTables([...fills16, ...specks], text16)).toEqual([]);
  });

  it("finds the same bands among many fills of distinct heights in a few milliseconds", () => {
    // 4 900 fills, each of its own height: compared pair by pair, 24 million tests.
    const specks = Array.from({ length: 4900 }, (_, i) => box(600, 601, 300 + i * 3, 301 + i * 3));
    const started = performance.now();
    const tables = findBandedTables([...fills16, ...specks], text16);
    expect(performance.now() - started).toBeLessThan(100);
    expect(tables).toHaveLength(1);
  });
});
