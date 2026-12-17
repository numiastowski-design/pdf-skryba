import { describe, expect, it } from "vitest";

import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { ruledFieldsMerge, splitRuledBlanks, withRuledFields } from "./ruled-fields";

const word = (text: string, x: number, width: number, y: number, height = 9): Fragment => ({
  text,
  x,
  y,
  width,
  height,
});
const v = (x: number, yMin: number, yMax: number): ClassifiedLine => ({
  orientation: "vertical",
  x,
  yMin,
  yMax,
  thickness: 0.4,
});
const h = (y: number, xMin: number, xMax: number): ClassifiedLine => ({
  orientation: "horizontal",
  y,
  xMin,
  xMax,
  thickness: 0.4,
});

// sample_2653 p1, the box of six labels inside the form's frame (measured 17/12/2026): its top and bottom rules cross it,
// the five between them start at 227.3, past the labels, and run to its right border: the lines to write on.
const rows = [651.5, 633.5, 615.5, 597.5, 579.5, 561.5, 543.5];
const grid: TableGrid = { rowBoundaries: rows, colBoundaries: [60.0, 552.0] };
const box = [
  v(60.0, 543.5, 651.5),
  v(552.0, 543.5, 651.5),
  h(651.5, 60.0, 552.0),
  h(543.5, 60.0, 552.0),
  ...rows.slice(1, -1).map((y) => h(y, 227.3, 552.0)),
];
const labels = ["Location", "Date", "Department", "Program", "ID Number", "Phone"].map((text, row) =>
  word(text, 60.0, 6 * text.length, rows[row + 1]! + 5),
);

describe("withRuledFields (sample_2653 p1)", () => {
  it("🔴 rules that start at one x past the labels and run to the right border: the column of the blanks to fill", () => {
    // FAILS WITH (17/12/2026): Cannot find module './ruled-fields' — no such stage: the labels were published as six
    // paragraphs, the lines to write on lost.
    expect(withRuledFields(grid, box, labels).colBoundaries).toEqual([60.0, 227.3, 552.0]);
  });

  it("🔴 each label and its blank stay apart: no merge, though no stroke draws the new column", () => {
    // FAILS WITH (17/12/2026): Cannot find module './ruled-fields' — the merges read the missing strokes as one cell
    // spanning the label and its blank, the labels' column as one cell down the rows.
    const merge = ruledFieldsMerge(withRuledFields(grid, box, labels), box);
    expect(merge?.cells.every((cell) => cell.colspan === 1 && cell.rowspan === 1)).toBe(true);
  });

  it("a word past the rules' start is no blank: the grid stays as it is", () => {
    const filled = [...labels, word("Room 104", 300.0, 40.0, rows[2]! + 5)];
    expect(withRuledFields(grid, box, filled).colBoundaries).toEqual([60.0, 552.0]);
  });

  it("a row with no label is no form row: the grid stays as it is", () => {
    expect(withRuledFields(grid, box, labels.slice(1)).colBoundaries).toEqual([60.0, 552.0]);
  });

  it("a single such rule is no form: one line under a framed paragraph", () => {
    const one = [...box.slice(0, 4), h(rows[1]!, 227.3, 552.0)];
    expect(withRuledFields(grid, one, labels).colBoundaries).toEqual([60.0, 552.0]);
  });

  it("rules that start at different places are no column", () => {
    const ragged = [...box.slice(0, 4), h(rows[1]!, 227.3, 552.0), h(rows[2]!, 300.0, 552.0)];
    expect(withRuledFields(grid, ragged, labels).colBoundaries).toEqual([60.0, 552.0]);
  });

  it("a vertical stroke at the rules' start is a drawn column, not the start of ruled blanks: left to the merges", () => {
    expect(withRuledFields(grid, [...box, v(227.3, 543.5, 651.5)], labels).colBoundaries).toEqual([60.0, 552.0]);
  });

  it("a grid of its own merges is left to them", () => {
    expect(ruledFieldsMerge({ rowBoundaries: rows, colBoundaries: [60.0, 300.0, 552.0] }, box)).toBeUndefined();
  });
});

// 10-lpc p32 (measured 17/12/2026): the frame of the Form of Tender (72.3..538.9), its prose from 742.4 down to 267.4,
// then five rows ruled border to border, a separator at 383.3 down their height, a label left of it, nothing right.
// Word paints them cell by cell: each rule in two pieces at the separator, the separator one piece per row.
const frameRows = [742.4, 267.4, 247.1, 226.7, 206.3, 186.0, 165.6];
const frame: TableGrid = { rowBoundaries: frameRows, colBoundaries: [72.3, 538.9] };
const frameLines = [
  v(72.3, 165.9, 742.2),
  v(538.9, 165.9, 742.2),
  h(742.4, 72.5, 538.7),
  ...frameRows.slice(1).flatMap((y) => [h(y, 72.5, 383.1), h(y, 383.6, 538.7)]),
  ...frameRows.slice(2).map((y, row) => v(383.3, y + 0.24, frameRows[row + 1]! - 0.24)),
];
const tenderWords = [
  word("I warrant that I am authorised to sign this Tender for and on behalf of the Tenderer", 77.0, 440.0, 285.0),
  ...["Signed", "Print Name", "Dated", "In the Capacity of", "Authorised to sign Tender for and on behalf of"].map(
    (text, row) => word(text, 77.0, 5.4 * text.length, frameRows[row + 2]! + 5),
  ),
];

describe("splitRuledBlanks (10-lpc p32)", () => {
  it("🔴 a separator down the frame's last rows, labels left, blanks right: those rows are a grid of two columns", () => {
    // FAILS WITH (17/12/2026): splitRuledBlanks is not a function — the frame was published flat: « Signed », « Print
    // Name »… five paragraphs, the answer column lost.
    expect(splitRuledBlanks(frame, frameLines, tenderWords)).toEqual([
      { rowBoundaries: [742.4, 267.4], colBoundaries: [72.3, 538.9] },
      { rowBoundaries: frameRows.slice(1), colBoundaries: [72.3, 383.3, 538.9] },
    ]);
  });

  it("a word right of the separator is no blank: left to the partial separators", () => {
    const answered = [...tenderWords, word("J. Smith", 400.0, 40.0, frameRows[3]! + 5)];
    expect(splitRuledBlanks(frame, frameLines, answered)).toEqual([frame]);
  });

  it("a separator that stops above the frame's bottom is no answer column", () => {
    const short = frameLines.filter((line) => line.orientation === "horizontal" || line.x !== 383.3 || line.yMin > 206);
    expect(splitRuledBlanks(frame, short, tenderWords)).toEqual([frame]);
  });

  it("one ruled row is a framed label, not a form", () => {
    const oneRow = { rowBoundaries: [742.4, 186.0, 165.6], colBoundaries: [72.3, 538.9] };
    const lines = [
      ...frameLines.slice(0, 2),
      v(383.3, 165.9, 186.0),
      ...[742.4, 186.0, 165.6].map((y) => h(y, 72.5, 538.7)),
    ];
    expect(splitRuledBlanks(oneRow, lines, tenderWords)).toEqual([oneRow]);
  });
});
