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

describe("cost: a page of many fills of one colour", () => {
  it("20 000 fills each holding a word (highlighted text) are read in linear time", () => {
    // MAX_VISIBLE_MARKS fills of one colour, a regular grid of 200 by 100, each holding the centre of a word: the
    // nesting test and the facts paid every pair, about 4e8 comparisons.
    const many = Array.from({ length: 20_000 }, (_, at) => {
      const [col, row] = [at % 200, Math.floor(at / 200)];
      return { color: "#ffff00", xMin: col * 4, xMax: col * 4 + 3, yMin: row * 8, yMax: row * 8 + 6 };
    });
    const words = many.map((fill) => ({ text: "w", x: fill.xMin, y: fill.yMin + 1, width: 3, height: 4 }));
    const started = performance.now();
    cardGridsOf(many, words, 4, 2);
    // FAILS WITH (17/12/2026): expected 30817.3601 to be less than 1000 — 31 s for the page.
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("cost: a page of many colours, each four fills in a grid", () => {
  it("5 000 colours, each a 2 × 2 grid over 2 000 words: no grid, under 3 s", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected [ { …(2) }, { …(2) }, …(4998) ] to deeply equal [] — 5 000
    // grids, one per colour, in 15 s: `MAX_CARD_PANELS` bounded each colour, not the page.
    const many = Array.from({ length: 5000 }, (_, colour) =>
      [
        [0, 0],
        [210, 0],
        [0, 210],
        [210, 210],
      ].map(([x, y]) => ({
        color: `#${colour.toString(16).padStart(6, "0")}`,
        xMin: x!,
        xMax: x! + 200,
        yMin: y!,
        yMax: y! + 200,
      })),
    ).flat();
    const words = Array.from({ length: 2000 }, (_, at) => ({
      text: "w",
      x: (at % 2 === 0 ? 10 : 220) + (at % 40),
      y: (at % 4 < 2 ? 10 : 220) + (at % 150),
      width: 3,
      height: 4,
    }));
    const started = performance.now();
    const grids = cardGridsOf(many, words, 4, 2);
    expect(grids).toEqual([]);
    expect(performance.now() - started).toBeLessThan(3000);
  }, 120_000);
});

describe("cost: tall narrow fills beside the words", () => {
  it("20 000 fills one point wide, each as tall as 20 000 words beside it: under 3 s", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected 5540.5578000000005 to be less than 3000 — each fill scanned
    // every word centre of its height, 4e8 tests.
    const fills = Array.from({ length: 20_000 }, (_, at) => ({
      color: "#000000",
      xMin: 500 + at * 0.01,
      xMax: 501 + at * 0.01,
      yMin: 0,
      yMax: 20_000,
    }));
    const words = Array.from({ length: 20_000 }, (_, at) => ({ text: "w", x: 50, y: at, width: 3, height: 1 }));
    const started = performance.now();
    const grids = cardGridsOf(fills, words, 4, 2);
    const elapsed = performance.now() - started;
    expect(grids).toEqual([]);
    expect(elapsed).toBeLessThan(3000);
  }, 120_000);
});
