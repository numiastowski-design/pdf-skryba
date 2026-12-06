/** The big whites (`./column-whites.ts`), through `findPageColumns`, on boxes. Units: points, y upwards, page 600 x 800.
 *  The newspaper `sd-2479793` p1 (06/12/2026): a sidebar down the whole left of the page, and on its right an article
 *  whose title runs over its two columns. Each case states its failure value. */
import { describe, expect, it } from "vitest";

import { whiteColumns } from "./column-whites";
import { findPageColumns, type ColumnText } from "./page-columns";

const PAGE = { xMin: 0, xMax: 600, yMin: 0, yMax: 800 };

/** `count` lines of text from `xMin` to `xMax`, the first baseline at `top`, `leading` apart, at `size`. */
function lines(xMin: number, xMax: number, top: number, count: number, size = 10, leading = 12): ColumnText[] {
  return Array.from({ length: count }, (_, index) => {
    const baseline = top - index * leading;
    return { xMin, xMax, yMin: baseline - 0.22 * size, yMax: baseline + 0.78 * size, baseline, fontSize: size };
  });
}
const columnsOf = (texts: ColumnText[]) =>
  findPageColumns({ page: PAGE, texts, marks: [], tables: [] }).columns.map((line) => Math.round(line.x));
/** The big whites alone, between the page's top and bottom: the full-width search would see the joints these boxes
 *  leave out. */
const whitesOf = (texts: ColumnText[]) =>
  whiteColumns(
    texts.map((text) => ({ ...text, kind: "text" as const })),
    [],
    PAGE,
    10,
    { left: 1e9 },
  ).map((line) => Math.round(line.x));

describe("a big white is a column where no full-width white opens one", () => {
  it("the whites alone find the two gutters of a page in columns (the witness the next cases differ from)", () => {
    expect(whitesOf([...lines(50, 250, 700, 20), ...lines(300, 500, 700, 20)])).toEqual([275]);
  });

  it("the article beside a sidebar: the white between its two columns, under its title, is a column", () => {
    const texts = [
      ...lines(20, 140, 760, 60),
      ...lines(180, 580, 740, 1, 20),
      ...lines(180, 370, 700, 40),
      ...lines(400, 580, 700, 40),
    ];
    // Failure value: [160] (the sidebar crosses every full-width white, so the article reads as one column).
    expect(columnsOf(texts)).toEqual([160, 385]);
  });

  it("a white of justified spaces is no column: the words after it do not start together", () => {
    const river = [0, 1, 2, 3].flatMap((index) => {
      const baseline = 700 - index * 12;
      const start = 330 + index * 7;
      return [
        { xMin: 50, xMax: 320, yMin: baseline - 2.2, yMax: baseline + 7.8, baseline, fontSize: 10 },
        { xMin: start, xMax: 500, yMin: baseline - 2.2, yMax: baseline + 7.8, baseline, fontSize: 10 },
      ];
    });
    // Failure value: [325] (four whites one under the other, wider than half a size).
    expect(whitesOf([...lines(50, 500, 740, 1), ...river, ...lines(50, 500, 640, 1)])).toEqual([]);
  });

  it("a bullet is no column: under 40 pt of text on its side", () => {
    const bullets = [...lines(50, 55, 700, 4), ...lines(70, 500, 700, 4)];
    // Failure value: [63] (the white between the bullets and their text).
    expect(whitesOf([...lines(50, 500, 740, 1), ...bullets, ...lines(50, 500, 640, 1)])).toEqual([]);
  });
});
