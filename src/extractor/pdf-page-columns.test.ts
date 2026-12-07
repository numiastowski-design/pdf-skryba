/** What the columns are handed from the text runs (`./pdf-page-columns.ts`), on runs built in memory: a written space
 *  blocks where it stands, and nothing ties the runs of one column to those of the next. */
import { describe, expect, it } from "vitest";

import { pageColumnsOf } from "./pdf-page-columns";
import type { PdfSourcePage } from "./pdf-source";
import type { PdfPageSignals } from "./pdf-table-detector";

const SIZE = 9;
const run = (text: string, x: number, y: number, width: number) =>
  ({ text, x, y, width, height: SIZE, fontSize: SIZE, isRotated: false }) as PdfSourcePage["runs"][number];

/** One justified line from `x` to `x + 141.6`: four words, a written space after each of the first three. Odd lines
 *  move the words, as justified prose does: its spaces never line up into a white of their own. */
const line = (x: number, y: number, odd: boolean) => {
  const [a, b, c] = odd ? [44, 40, 20] : [30, 60, 12];
  return [
    run("verte", x, y, a),
    run(" ", x + a, y, 5.8),
    run("Malheureusement", x + a + 5.8, y, b),
    run(" ", x + a + b + 5.8, y, 5.8),
    run("les", x + a + b + 11.6, y, c),
    run(" ", x + a + b + c + 11.6, y, 5.8),
    run("circons-", x + a + b + c + 17.4, y, 124.2 - a - b - c),
  ];
};

const signals = { grids: [], visibleByPage: new Map(), visibleOverflowPages: new Set() } as unknown as PdfPageSignals;

describe("pageColumnsOf on L'Alouette's three columns (`sd-2479793` p2, 14.1 pt gutters)", () => {
  it("finds both gutters though each column's baselines sit 1e-13 pt above the column on its left", () => {
    // `sd-2479793` p2: « , » ends the right column at y = 351.71, « Je » opens the middle one at y = 351.70; `47` p3:
    // 628.1 and 628.0999999999999. Sorted by exact baseline, the right column's runs came first.
    const runs = Array.from({ length: 30 }, (_, index) => index).flatMap((index) => {
      const y = 700 - index * 9.5;
      const odd = index % 2 === 1;
      return [...line(51.6, y, odd), ...line(207.2, y + 1e-13, odd), ...line(362.8, y + 2e-13, odd)];
    });
    const page = { width: 708.7, height: 938.3, bottom: 0, runs } as unknown as PdfSourcePage;
    // Failure value (4.3.0 to 4.6.0): [] — joints from the end of a right column back to the start of a left one (207.2
    // to 660 pt on the real page) barred both gutters: the page was read in rows across its columns.
    expect(pageColumnsOf(page, 0, signals).columns.map((column) => Math.round(column.x))).toEqual([200, 356]);
  });
});
