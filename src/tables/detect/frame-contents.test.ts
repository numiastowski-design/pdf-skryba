import { describe, expect, it } from "vitest";

import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { withFrameContents } from "./frame-contents";

const v = (x: number, yMin: number, yMax: number, thickness = 0.4): ClassifiedLine => ({
  orientation: "vertical",
  x,
  yMin,
  yMax,
  thickness,
});
const h = (y: number, xMin: number, xMax: number, thickness = 0.4): ClassifiedLine => ({
  orientation: "horizontal",
  y,
  xMin,
  xMax,
  thickness,
});

// sample_2653 p1 (measured 17/12/2026): a frame of 1 pt (54..558, 94..674) cut by its own rules across it (482, 166),
// holding a box of six ruled labels (60..552, 543.5..651.5) and a bordered checklist (60 | 306 | 552, 370.5..458).
const frame = [v(54, 94, 674, 1), v(558, 94, 674, 1), ...[674, 482, 166, 94].map((y) => h(y, 54, 558, 1))];
const labelsBox = [
  v(60, 543.5, 651.5),
  v(552, 543.5, 651.5),
  h(651.5, 60, 552),
  h(543.5, 60, 552),
  ...[633.5, 615.5, 597.5, 579.5, 561.5].map((y) => h(y, 227.3, 552)),
];
const checklist = [
  v(60, 370.5, 458),
  v(306, 370.5, 458),
  v(552, 370.5, 458),
  ...[458, 440.5, 423, 405.5, 388, 370.5].map((y) => h(y, 60, 552)),
];
const word = (text: string, x: number, width: number, y: number): Fragment => ({ text, x, y, width, height: 9 });
// The form's words: each inside a box, or across the frame's width above, between and below them.
const words = [
  word("Use this worksheet to confirm the most current contact", 60, 400, 660),
  word("Location", 60, 40, 638),
  word("Checklist", 60, 50, 462),
  word("Task", 64, 25, 445),
  word("Status", 310, 30, 445),
  word("Completed on October 6, 2023", 60, 150, 120),
];
const frameGrid: TableGrid = {
  rowBoundaries: [
    674, 651.5, 633.5, 615.5, 597.5, 579.5, 561.5, 543.5, 482, 458, 440.5, 423, 405.5, 388, 370.5, 166, 94,
  ],
  colBoundaries: [54, 558],
};

describe("withFrameContents (sample_2653 p1)", () => {
  it("🔴 a one-column frame holding grids of its own gives way to them, each box apart", () => {
    // FAILS WITH (17/12/2026): Cannot find module './frame-contents' — the frame won the vote, the boxes inside it were
    // dropped as nested, and the frame was published flat: the checklist « Task | Status » as « Task Status ».
    const grids = withFrameContents([frameGrid], [...frame, ...labelsBox, ...checklist], words);
    expect(grids.map((grid) => grid.colBoundaries)).toEqual([
      [60, 306, 552],
      [60, 552],
    ]);
    expect(grids.map((grid) => [grid.rowBoundaries[0], grid.rowBoundaries.at(-1)])).toEqual([
      [458, 370.5],
      [651.5, 543.5],
    ]);
  });

  it("a frame with nothing drawn inside it stays", () => {
    expect(withFrameContents([frameGrid], frame, words)).toEqual([frameGrid]);
  });

  it("a grid of two columns or more is a table, not a frame: what it holds is its own", () => {
    const table: TableGrid = { ...frameGrid, colBoundaries: [54, 300, 558] };
    expect(withFrameContents([table], [...frame, v(300, 94, 674), ...labelsBox, ...checklist], words)).toEqual([table]);
  });

  it("a rule touching the frame is the frame's, not a grid inside it (10-lpc p32: its rows run border to border)", () => {
    const rowsOnTheFrame = [v(378, 166, 267), ...[267, 247, 227, 206, 186].map((y) => h(y, 54, 558))];
    expect(withFrameContents([frameGrid], [...frame, ...rowsOnTheFrame], words)).toEqual([frameGrid]);
  });

  it("a box with words beside it is a cell of the frame's rows, not its content (18 p16)", () => {
    // FAILS WITH (17/12/2026), without the text reading: expected [ { …(2) } ] to deeply equal [ { …(2) } ] — the box
    // took the table's place: table 3.5 published as four paragraphs.
    const table: TableGrid = { rowBoundaries: [454.6, 434.3, 414.0, 385.9, 365.5], colBoundaries: [36.3, 971.8] };
    const cellBox = [h(413.7, 348.3, 659.7), h(386.1, 348.3, 659.7), v(348.3, 386.1, 413.7), v(659.7, 386.1, 413.7)];
    const tableLines = [
      v(36.3, 365.5, 454.6),
      v(971.8, 365.5, 454.6),
      ...table.rowBoundaries.map((y) => h(y, 36.3, 971.8)),
    ];
    const beside = [
      word("Nombre de pages traitées", 118.7, 146.8, 395.0),
      word("Nombre de pages", 453.6, 100.7, 395.0),
    ];
    expect(withFrameContents([table], [...tableLines, ...cellBox], beside)).toEqual([table]);
  });

  it("fills are no rules: the bars of a chart in a frame make no grid (55 p14)", () => {
    // FAILS WITH (17/12/2026), fills read: expected [ { …(2) } ] to deeply equal [ { …(2) } ] — the bars made a grid.
    const bars = [100, 200, 300].flatMap((x) => [
      v(x, 200, 400, 24),
      v(x + 24, 200, 400, 24),
      h(200, x, x + 24, 24),
      h(400, x, x + 24, 24),
    ]);
    expect(withFrameContents([frameGrid], [...frame, ...bars], [])).toEqual([frameGrid]);
  });
});
