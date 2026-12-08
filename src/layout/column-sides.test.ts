/** The sides of a column line (`./column-sides.ts`): a side holding only markers is no column. Synthetic boxes, units:
 *  points, y upwards, 10 pt text, 12 pt leading. Each case states its failure value. */
import { describe, expect, it } from "vitest";

import { withSides, type Obstacle } from "./column-sides";
import { findPageColumns, type ColumnText } from "./page-columns";

const SIZE = 10;
const LEADING = 12;
const TOP = 700;

const text = (xMin: number, xMax: number, baseline: number): Obstacle => ({
  xMin,
  xMax,
  yMin: baseline - 0.22 * SIZE,
  yMax: baseline + 0.78 * SIZE,
  kind: "text",
  baseline,
  fontSize: SIZE,
});
/** `count` lines from `xMin` to `xMax`, the first baseline at `top`, one every `step` lines. */
const lines = (xMin: number, xMax: number, count: number, { top = TOP, step = 1 } = {}): Obstacle[] =>
  Array.from({ length: count }, (_, index) => text(xMin, xMax, top - index * step * LEADING));

/** A line over the 48 lines of the page, in a white `width` wide. */
const line = (x: number, width: number) => ({ x, width, top: TOP + 8, bottom: TOP - 47 * LEADING - 3 });
const kept = (candidates: ReturnType<typeof line>[], obstacles: Obstacle[]): number[] =>
  withSides(candidates, obstacles, { left: 1e9 }).map((found) => found.x);

// A catalogue's two columns of entries: the left column's lines 6 pt off the right one's; in the right column, one
// number per entry of six lines, 1.1 em wide, 24 pt left of its text; the gutter is 34 pt wide.
const leftColumn = lines(65, 280, 48, { top: TOP - 6 });
const numbers = lines(314, 325, 8, { step: 6 });
const entries = lines(349, 560, 48);
const GUTTER = line(297, 34);
const AFTER_NUMBERS = line(337, 24);

describe("a side holding only markers is no column: the line between the markers and their text goes", () => {
  it("one number per entry, on the entry's first line: the gutter stays, the numbers' line goes", () => {
    // Failure value: [297, 337] (the numbers' side is 40 pt wide and holds eight lines: the numbers in a cell of their
    // own, away from their entries).
    expect(kept([GUTTER, AFTER_NUMBERS], [...leftColumn, ...numbers, ...entries])).toEqual([297]);
  });

  it("the same page through the page search: one line, in the gutter", () => {
    const texts = [...lines(30, 41, 8, { step: 6, top: TOP - 6 }), ...leftColumn, ...numbers, ...entries];
    const { columns } = findPageColumns({
      page: { xMin: 0, xMax: 600, yMin: 0, yMax: 800 },
      texts: texts as ColumnText[],
      marks: [],
      tables: [],
    });
    // Failure value: [297, 337].
    expect(columns.map((column) => Math.round(column.x))).toEqual([297]);
  });

  it("markers at the right of their entries (a page number after each): their line goes too", () => {
    const blocks = lines(65, 400, 48);
    const pages = lines(445, 465, 8, { step: 6, top: TOP - 5 * LEADING });
    // Failure value: [422] (the page numbers in a cell of their own).
    expect(kept([line(422, 45)], [...blocks, ...pages])).toEqual([]);
  });

  it("both columns on the same baselines: the narrower white goes first, the numbers join the nearer text", () => {
    const sameGrid = lines(65, 280, 48);
    // Failure value: [297, 337] with no marker rule; [337] were the gutter to go first.
    expect(kept([GUTTER, AFTER_NUMBERS], [...sameGrid, ...numbers, ...entries])).toEqual([297]);
  });
});

describe("what stays a column beside short texts", () => {
  it("short labels on no line of the text beside them (6 pt off its baselines): a narrow column", () => {
    const labels = lines(314, 325, 8, { step: 6, top: TOP - 6 });
    const leftOnOtherGrid = lines(65, 280, 48, { top: TOP - 3 });
    // Failure value: [297] (labels taken for markers though none stands on a line of the text).
    expect(kept([GUTTER, AFTER_NUMBERS], [...leftOnOtherGrid, ...labels, ...entries])).toEqual([297, 337]);
  });

  it("a narrow column of short words with one line of 5 em: a column", () => {
    const words = [...lines(302, 325, 7, { step: 6 }), text(302, 352, TOP - 42 * LEADING)];
    const beside = lines(380, 560, 48);
    // Failure value: [297] (the line after the words dropped though one of them is no marker).
    expect(kept([GUTTER, line(366, 28)], [...leftColumn, ...words, ...beside])).toEqual([297, 366]);
  });

  it("one short text per line of the text beside it (a table's first column): rows, the line stays", () => {
    const firstCells = lines(314, 325, 48);
    // Failure value: [297] (a table's column taken for markers).
    expect(kept([GUTTER, AFTER_NUMBERS], [...leftColumn, ...firstCells, ...entries])).toEqual([297, 337]);
  });

  it("five short cells on five lines that follow one another, among other lines above and below: still rows", () => {
    // A borderless invoice: a quantity on each of five rows, addresses above and totals below on the same side across.
    const quantities = lines(314, 325, 5, { top: TOP - 20 * LEADING });
    // Failure value: [297] (five cells against 48 lines across counted as one marker per entry of several lines).
    expect(kept([GUTTER, AFTER_NUMBERS], [...leftColumn, ...quantities, ...entries])).toEqual([297, 337]);
  });

  it("a picture among the short texts: a column of pictures, the line stays", () => {
    const picture: Obstacle = { xMin: 304, xMax: 328, yMin: 400, yMax: 430, kind: "image" };
    // Failure value: [297] (a side with a picture taken for markers).
    expect(kept([GUTTER, AFTER_NUMBERS], [...leftColumn, ...numbers, picture, ...entries])).toEqual([297, 337]);
  });
});

describe("a text without a sound font size is not read (security review, 08/12/2026)", () => {
  // A narrow column of lines 4 em wide, one line in three of the entries beside it: too wide for markers.
  const narrow = lines(302, 342, 16, { step: 3 });
  const found = (extra: ColumnText[]): number[] =>
    findPageColumns({
      page: { xMin: 0, xMax: 600, yMin: 0, yMax: 800 },
      texts: [...([...leftColumn, ...narrow, ...entries] as ColumnText[]), ...extra],
      marks: [],
      tables: [],
    }).columns.map((column) => Math.round(column.x));
  /** A sliver inside each line of the narrow column, of the given font size. */
  const slivers = (fontSize: number): ColumnText[] =>
    narrow.map((box) => ({ ...(box as ColumnText), xMin: 310, xMax: 311, fontSize }));

  it("the narrow column alone: a line on each side of it", () => {
    expect(found([])).toEqual([291, 346]);
  });

  it.each([Number.NaN, Infinity, 0, -10])("a sliver of size %d in each of its lines changes nothing", (fontSize) => {
    // Failure value: [291] (the size of a line is its largest: against a size that is no number no line is too wide
    // for a marker, and the narrow column lost its line).
    expect(found(slivers(fontSize))).toEqual([291, 346]);
  });
});
