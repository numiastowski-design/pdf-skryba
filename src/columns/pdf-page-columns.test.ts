/** What the columns are handed from the text runs (`./pdf-page-columns.ts`), on runs built in memory: a written space
 *  blocks where it stands, and nothing ties the runs of one column to those of the next. */
import { describe, expect, it } from "vitest";

import { pageColumnsOf } from "./pdf-page-columns";
import type { PdfSourcePage } from "../extractor/pdf-source";
import type { PdfPageSignals } from "../tables";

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

describe("a tab drawn as one wide space run (`05-canada` p10, 16/12/2026)", () => {
  /** A financial statement: a label, then ONE space run out to the figures (Word's tab), then a figure; twelve lines. */
  const statement = (tab: (labelEnd: number) => number) =>
    Array.from({ length: 12 }, (_, index) => index).flatMap((index) => {
      const y = 700 - index * 12;
      const labelEnd = 50 + 60 + (index % 3) * 25;
      const figures = labelEnd + tab(labelEnd);
      return [
        run("Loans receivable", 50, y, labelEnd - 50),
        run(" ", labelEnd, y, tab(labelEnd)),
        run("8,508", figures, y, 30),
      ];
    });
  const pageOf = (runs: PdfSourcePage["runs"]) =>
    ({ width: 612, height: 792, bottom: 0, runs }) as unknown as PdfSourcePage;

  it("a space run several em wide does not block the column it stands in", () => {
    const page = pageOf(statement((labelEnd) => 300 - labelEnd));
    // FAILS WITH (16/12/2026): [] — every tab blocked the white between the labels and the figures.
    expect(pageColumnsOf(page, 0, signals).columns.map((column) => Math.round(column.x))).toEqual([230]);
  });

  it("a tab on a line alone between two corridors still blocks: a running footer « title ⇥ 14 » (`17-fr` p10)", () => {
    const footer = [
      run("Canada Account Annual Report 2023-2024", 50, 40, 170),
      run(" ", 220, 40, 290),
      run("14", 510, 40, 10),
    ];
    const page = pageOf([...statement((labelEnd) => 300 - labelEnd), ...footer]);
    const lines = pageColumnsOf(page, 0, signals).columns;
    // FAILS WITH (16/12/2026): [[260, 38]] — the statement's line ran on through the footer's tab, and the footer
    // became a row of the statement's zone.
    expect(lines.map((line) => [Math.round(line.x), Math.round(line.bottom)])).toEqual([[230, 566]]);
  });

  it("a space run 1.5 em wide still blocks: a justified line's word space reaches it (`47` p4, 1.51 em)", () => {
    const page = pageOf(statement(() => 1.5 * SIZE));
    // Failure value, a threshold under 1.51 em: one line in the 13.5 pt white of every line.
    expect(pageColumnsOf(page, 0, signals).columns).toEqual([]);
  });
});

describe("a table region as thin as a rule (`05-canada` p10, 16/12/2026)", () => {
  /** The statement of the block above, its labels tabbed out to its figures. */
  const statement = Array.from({ length: 12 }, (_, index) => index).flatMap((index) => {
    const y = 700 - index * 12;
    const labelEnd = 50 + 60 + (index % 3) * 25;
    return [run("Loans receivable", 50, y, labelEnd - 50), run("8,508", 300, y, 30)];
  });
  const pageOf = () => ({ width: 612, height: 792, bottom: 0, runs: statement }) as unknown as PdfSourcePage;

  /** The statement with a table region around the rule under its first line, `height` pt high (`05-canada` p10: the
   *  detector's « vector-borders » regions, 2.4 pt, one per drawn rule). */
  const withRegion = (height: number) =>
    ({
      grids: [
        { pageIndex: 0, grid: { colBoundaries: [50, 340], rowBoundaries: [696.5 - height / 2, 696.5 + height / 2] } },
      ],
      visibleByPage: new Map(),
      visibleOverflowPages: new Set(),
    }) as unknown as PdfPageSignals;

  it("a table region thinner than a bar is a rule, not a wall across the column", () => {
    const page = pageOf();
    // FAILS WITH (16/12/2026): [] — the 2.4 pt region, one opaque block (rule 8), cut the line under the first label.
    expect(pageColumnsOf(page, 0, withRegion(2.4)).columns.map((column) => Math.round(column.x))).toEqual([230]);
  });

  it("a table region as high as a line of text is still a wall", () => {
    const page = pageOf();
    // Failure value: [230], a region read as a rule whatever its height.
    expect(pageColumnsOf(page, 0, withRegion(9)).columns.map((column) => Math.round(column.x))).not.toEqual([230]);
  });
});

describe("pageColumnsOf without the thin rules (an article document, 08/12/2026)", () => {
  // A running title over two rules, then two columns: the Federal Register's page (`sd-4133285` p3), where the rules
  // cut the 15.5 pt white under the title into 7.9, 4 and 3.6 pt; here a 13 pt white into 4.5, 3 and 3.5 pt.
  const columns = Array.from({ length: 30 }, (_, index) => index).flatMap((index) => [
    ...line(51.6, 700 - index * 9.5, index % 2 === 1),
    ...line(207.2, 700 - index * 9.5, index % 2 === 1),
  ]);
  const running = run("Journal / Vol. 80 / Notices", 51.6, 722, 297.2);
  const rule = (y: number) => ({ kind: "stroke" as const, xMin: 45, xMax: 355, yMin: y, yMax: y });
  const page = { width: 400, height: 800, bottom: 0, runs: [running, ...columns] } as unknown as PdfSourcePage;
  const ruled = {
    grids: [],
    visibleByPage: new Map([[0, [rule(716), rule(712)]]]),
    visibleOverflowPages: new Set(),
  } as unknown as PdfPageSignals;

  it("with the rules, the gutter does not run over the columns' whole height", () => {
    const found = pageColumnsOf(page, 0, ruled).columns;
    // The defect this option answers; if the geometry learns to read such rules, this case changes with it.
    expect(found.some((column) => column.top > 700 && column.bottom < 700 - 28 * 9.5)).toBe(false);
  });

  it("without them, one line from the first baseline to the last", () => {
    const found = pageColumnsOf(page, 0, ruled, true).columns;
    // Failure value: [] or pieces of a line.
    expect(found).toHaveLength(1);
    expect(found[0]!.top).toBeGreaterThan(700);
    expect(found[0]!.bottom).toBeLessThan(700 - 28 * 9.5);
  });

  it("a rule drawn as a flat filled bar, 3.5 pt high, is a rule too", () => {
    const bar = (y: number) => ({ kind: "fill" as const, xMin: 45, xMax: 355, yMin: y - 1.75, yMax: y + 1.75 });
    const barred = { ...ruled, visibleByPage: new Map([[0, [bar(716), bar(711)]]]) } as unknown as PdfPageSignals;
    const found = pageColumnsOf(page, 0, barred, true).columns;
    // Failure value: [] (an annual report's figures: the bars under its header kept, no gutter, no table).
    expect(found).toHaveLength(1);
    expect(found[0]!.top).toBeGreaterThan(700);
  });

  it("a filled box as high as a line of text is no rule", () => {
    const box = { kind: "fill" as const, xMin: 45, xMax: 355, yMin: 600, yMax: 612 };
    const boxed = { ...ruled, visibleByPage: new Map([[0, [box]]]) } as unknown as PdfPageSignals;
    const whole = pageColumnsOf(page, 0, ruled, true).columns[0]!;
    const found = pageColumnsOf(page, 0, boxed, true).columns;
    // Failure value: the same line as without the box (a coloured band across the columns ignored).
    expect(found.some((column) => column.top === whole.top && column.bottom === whole.bottom)).toBe(false);
  });
});
