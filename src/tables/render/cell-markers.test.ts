/**
 * A character-sized picture inside a table cell, before the cell's first word, is published at the start of that cell's
 * paragraph; one the cell cannot place is counted as lost, never dropped unseen (16/12/2026,
 * `./cell-markers.ts`). The real case: `06-sshrcs` p22, a money bag before « Value: » (`cell-markers.fixtures.test.ts`).
 */
import { describe, expect, it } from "vitest";
import type { Inline, IRBlock } from "doc-ir";
import type { GlyphFragment } from "../../extractor/glyph-positions";
import type { PositionedItem } from "../../model";
import { renderTableRegion } from "./pdf-table-render";
import type { CellMarkers, MarkerBox } from "./cell-markers";

type TableBlock = Extract<IRBlock, { kind: "table" }>;

const glyph = (text: string, x: number, y: number): GlyphFragment => ({
  text,
  x,
  y,
  width: 6,
  height: 8,
  isSpace: text.trim().length === 0,
  matrix: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
  runId: 0,
  isStroked: false,
  paintCount: 1,
});

/** Letters set one after the other from `x`, as one word. */
const word = (text: string, x: number, y: number): GlyphFragment[] =>
  [...text].map((char, index) => glyph(char, x + index * 6, y));

// Rows 700 / 650 / 600; columns 100 | 250 | 400.
const grid = { rowBoundaries: [700, 650, 600], colBoundaries: [100, 250, 400] };
const text = [
  ...word("Value:", 140, 670),
  ...word("45", 260, 670),
  ...word("Duration:", 140, 620),
  ...word("2", 260, 620),
];

/** The page's marker rule, as `extractor/pdf-page-markers.ts` gives it: the first picture to the item's left on its
 *  height. A test double: the rule itself is that file's. */
const markersOf = (boxes: readonly MarkerBox[]): CellMarkers & { lost: MarkerBox[] } => {
  const lost: MarkerBox[] = [];
  return {
    boxes,
    placedBefore: (item: PositionedItem) => {
      const middle = item.y + item.fontSize / 2;
      return boxes.find((box) => middle >= box.yMin && middle <= box.yMax && item.x >= box.xMax);
    },
    imageOf: (box) => ({ sha256: `sha-${String(box.xMin)}-${String(box.yMin)}`, mimeType: "image/png" }),
    lose: (box) => lost.push(box),
    lost,
  };
};

const firstInlinesOf = (table: TableBlock, row: number, col: number): Inline[] => {
  const block = table.rows[row]!.cells[col]!.blocks[0]!;
  return block.kind === "paragraph" ? block.inlines : [];
};

describe("a small picture before a cell's first word", () => {
  it("opens the cell's paragraph, the word after it", () => {
    const bag = { xMin: 104, xMax: 126, yMin: 663, yMax: 685 };
    const markers = markersOf([bag]);
    const table = renderTableRegion(grid, text, undefined, [], {}, undefined, undefined, markers)![0] as TableBlock;
    // FAILS WITH (16/12/2026): AssertionError: expected [ { text: 'Value:' } ] to deeply equal [ { text: '', image: { …(2) } }, …(1) ]
    expect(firstInlinesOf(table, 0, 0)).toEqual([
      { text: "", image: { sha256: "sha-104-663", mimeType: "image/png" } },
      { text: " Value:" },
    ]);
    // The other cells keep their text alone, and nothing is lost.
    expect(firstInlinesOf(table, 1, 0)).toEqual([{ text: "Duration:" }]);
    expect(firstInlinesOf(table, 0, 1)).toEqual([{ text: "45" }]);
    expect(markers.lost).toEqual([]);
  });

  it("a picture in a cell that stands before no first word is counted as lost", () => {
    // Below the cell's first line: no word of its height stands to its right.
    const stray = { xMin: 104, xMax: 120, yMin: 652, yMax: 660 };
    const markers = markersOf([stray]);
    const table = renderTableRegion(grid, text, undefined, [], {}, undefined, undefined, markers)![0] as TableBlock;
    expect(firstInlinesOf(table, 0, 0)).toEqual([{ text: "Value:" }]);
    // FAILS WITH (16/12/2026): AssertionError: expected [] to deeply equal [ { xMin: 104, xMax: 120, …(2) } ]
    expect(markers.lost).toEqual([stray]);
  });

  it("a picture lying on the one that opens the cell is no loss; one that only touches it is", () => {
    // 06-sshrcs p28, the two boxes of the page: Word paints the calendar, then the same one squeezed to 6 pt over it.
    const calendar = { xMin: 104, xMax: 125.9, yMin: 663.3, yMax: 685.2 };
    const squeezed = { xMin: 104.15, xMax: 110.15, yMin: 663, yMax: 684.9 };
    const over = markersOf([calendar, squeezed]);
    const table = renderTableRegion(grid, text, undefined, [], {}, undefined, undefined, over)![0] as TableBlock;
    expect(firstInlinesOf(table, 0, 0)[0]!.image!.sha256).toBe("sha-104-663.3");
    // FAILS WITH (18/12/2026): expected [ { xMin: 104.15, xMax: 110.15, …(2) } ] to deeply equal []
    expect(over.lost).toEqual([]);
    const beside = { ...squeezed, xMin: 122, xMax: 134 };
    const touching = markersOf([calendar, beside]);
    renderTableRegion(grid, text, undefined, [], {}, undefined, undefined, touching);
    expect(touching.lost).toEqual([beside]);
  });

  it("a picture across a column boundary is no cell's: neither placed nor counted (a band under a heading)", () => {
    const band = { xMin: 100, xMax: 400, yMin: 640, yMax: 645 };
    const markers = markersOf([band]);
    const table = renderTableRegion(grid, text, undefined, [], {}, undefined, undefined, markers)![0] as TableBlock;
    expect(firstInlinesOf(table, 1, 0)).toEqual([{ text: "Duration:" }]);
    expect(markers.lost).toEqual([]);
  });

  it("a picture outside the grid is not the table's", () => {
    const outside = { xMin: 104, xMax: 126, yMin: 720, yMax: 742 };
    const markers = markersOf([outside]);
    renderTableRegion(grid, text, undefined, [], {}, undefined, undefined, markers);
    expect(markers.lost).toEqual([]);
  });

  it("a cell whose first word another cell's picture stands before keeps its text: the picture is its own cell's", () => {
    // The bag stands in the left cell with no word after it there; the rule, asked about the right cell's first word,
    // finds it. It stays the left cell's, and is counted as lost.
    const bag = { xMin: 230, xMax: 245, yMin: 663, yMax: 685 };
    const markers = markersOf([bag]);
    const table = renderTableRegion(grid, text, undefined, [], {}, undefined, undefined, markers)![0] as TableBlock;
    expect(firstInlinesOf(table, 0, 1)).toEqual([{ text: "45" }]);
    // FAILS WITH (16/12/2026): AssertionError: expected [] to deeply equal [ { xMin: 230, xMax: 245, …(2) } ]
    expect(markers.lost).toEqual([bag]);
  });
});
