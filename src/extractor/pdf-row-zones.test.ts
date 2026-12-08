/** The rows of a column zone (`./pdf-row-zones.ts`) on hand-made pages: a zone whose sides are not all prose is cut into
 *  one zone per row; an article's gutter and a sidebar are not; the tables of a zone's rows are one table. */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import type { PdfSourcePage } from "./pdf-source";
import { mergeRowTables, rowSplits, splitIntoRows } from "./pdf-row-zones";

const run = (x: number, y: number, width: number) => ({ text: "text", x, y, width, fontSize: 9, isRotated: false });
const pageOf = (runs: ReturnType<typeof run>[]): PdfSourcePage => ({ runs }) as unknown as PdfSourcePage;

const years = [413, 400, 386, 373, 346].map((y) => run(70, y, 29));
const titles = [
  [413, 112],
  [400, 123],
  [386, 207],
  [373, 311],
  [359, 231],
  [346, 293],
].map(([y, width]) => run(142, y!, width!));
const CV = pageOf([...years, ...titles]);
const CV_LINE = { x: 125.5, top: 420.8, bottom: 343.7 };

describe("rowSplits: a row opens under a crossing white with text on both sides", () => {
  it("years beside their titles, one title on two lines: five rows, the second line stays in its row", () => {
    const splits = rowSplits(CV)(CV_LINE);
    // Failure value: no split (one row, the years read as one column: « 2018 2017 2015 2001 »), or five splits (the
    // title's second line in a row of its own, facing an empty cell).
    expect(splits).toHaveLength(4);
    expect(splits.every((split, index) => split < years[index]!.y && split > years[index + 1]!.y)).toBe(true);
    // The fourth row holds both lines of the fourth title.
    expect(splits[3]).toBeLessThan(359);
  });

  it("two columns of prose on one baseline grid: an article, no rows", () => {
    const prose = [0, 1, 2, 3, 4, 5].flatMap((row) => [run(52, 700 - row * 9.5, 136), run(208, 700 - row * 9.5, 104)]);
    // Failure value: five splits (each line faces one), and the article is read across its gutter.
    expect(rowSplits(pageOf(prose))({ x: 200, top: 720, bottom: 640 })).toEqual([]);
  });

  it("a date beside a paragraph, twice: two rows, the paragraph whole in its row", () => {
    const dates = [700, 660].map((y) => run(72, y, 40));
    const paragraphs = [700, 690.5, 681, 660, 650.5].map((y) => run(150, y, 300));
    const splits = rowSplits(pageOf([...dates, ...paragraphs]))({ x: 130, top: 710, bottom: 645 });
    expect(splits).toHaveLength(1);
    expect(splits[0]).toBeLessThan(681);
    expect(splits[0]).toBeGreaterThan(660);
  });

  it("cells that both run over two lines, the rows further apart than the lines: the line white opens no row", () => {
    const labels = [700, 690.5, 660, 650.5, 620, 610.5].map((y) => run(72, y, 50));
    const values = [700, 690.5, 660, 650.5, 620, 610.5].map((y, index) => run(150, y, index % 2 === 0 ? 300 : 120));
    const splits = rowSplits(pageOf([...labels, ...values]))({ x: 140, top: 710, bottom: 605 });
    // Failure value: five splits, each cell cut in two (the borderless table 17: « ...de depot et la » / « table de tri »).
    expect(splits).toHaveLength(2);
    expect(splits[0]).toBeLessThan(690.5);
    expect(splits[0]).toBeGreaterThan(660);
  });

  it("a sidebar of short lines beside prose on another line spacing: no row starts on one baseline, no rows", () => {
    const sidebar = [700, 688, 676, 664].map((y) => run(52, y, 60));
    const prose = [700, 690.5, 681, 671.5, 662].map((y) => run(208, y, 300));
    // Failure value: splits, and the sidebar is cut into pieces beside pieces of the prose.
    expect(rowSplits(pageOf([...sidebar, ...prose]))({ x: 200, top: 710, bottom: 655 })).toEqual([]);
  });
});

describe("splitIntoRows: one zone per row", () => {
  it("a zone of one cut becomes its rows, top first, marked as one group", () => {
    const zones = splitIntoRows([{ top: 420.8, bottom: 343.7, cuts: [125.5] }], rowSplits(CV));
    expect(zones).toHaveLength(5);
    expect(zones[0]!.top).toBe(420.8);
    expect(zones[4]!.bottom).toBe(343.7);
    expect(zones.every((zone, index) => index === 0 || zone.top === zones[index - 1]!.bottom)).toBe(true);
    expect(new Set(zones.map((zone) => zone.rows)).size).toBe(1);
    expect(zones[0]!.rows).toBeDefined();
  });

  it("a zone of several cuts, or one that holds zones, is left as it is", () => {
    const several = [{ top: 420.8, bottom: 343.7, cuts: [125.5, 300] }];
    expect(splitIntoRows(several, rowSplits(CV))).toEqual(several);
    const holding = [
      { top: 420.8, bottom: 343.7, cuts: [125.5], inner: [undefined, [{ top: 400, bottom: 350, cuts: [300] }]] },
    ];
    expect(splitIntoRows(holding, rowSplits(CV))).toEqual(holding);
  });
});

describe("mergeRowTables: the rows of one zone are one table", () => {
  const cell = (text: string) => ({ blocks: [{ kind: "paragraph", inlines: [{ text }] }] as IRBlock[] });
  const table = (...texts: string[]): IRBlock => ({ kind: "table", rows: [{ cells: texts.map(cell) }] });

  it("three one-row tables of one group: one table of three rows", () => {
    const merged = mergeRowTables([[table("2018", "a")], [table("2017", "b")], [table("2015", "c")]], [0, 0, 0]);
    // Failure value: three tables.
    expect(merged).toHaveLength(1);
    expect((merged[0] as { rows: unknown[] }).rows).toHaveLength(3);
  });

  it("a row already rendered as a table of several rows joins too (numbered items, the catalogue p7)", () => {
    const items = (...rows: string[][]): IRBlock => ({
      kind: "table",
      rows: rows.map((r) => ({ cells: r.map(cell) })),
    });
    const merged = mergeRowTables([[items(["94", "a"], ["95", "b"])], [items(["96", "c"])]], [0, 0]);
    // Failure value: two tables, the items' table cut where the zone's rows were cut.
    expect(merged).toHaveLength(1);
    expect((merged[0] as { rows: unknown[] }).rows).toHaveLength(3);
  });

  it("the joined table keeps its own marks, each column as wide as its widest part", () => {
    const sized = (widths: number[], ...texts: string[]): IRBlock => ({
      kind: "table",
      columnWidths: widths,
      rows: [{ cells: texts.map(cell) }],
    });
    const merged = mergeRowTables([[sized([20, 206], "94", "a")], [sized([22, 214], "96", "c")]], [0, 0]);
    // Failure value: [20, 206], the widths of the first part alone (the catalogue p7: 206.3 for 214.3).
    expect((merged[0] as { columnWidths: number[] }).columnWidths).toEqual([22, 214]);
  });

  it("another group, no group, or a row that is not one plain table starts again", () => {
    const heading = { kind: "heading", level: 1, inlines: [{ text: "t" }] } as IRBlock;
    const merged = mergeRowTables(
      [[table("a", "b")], [table("c", "d")], [table("e", "f")], [heading, table("g", "h")], [table("i", "j", "k")]],
      [0, 1, undefined, 1, 1],
    );
    expect(merged.map((block) => block.kind)).toEqual(["table", "table", "table", "heading", "table", "table"]);
  });
});
