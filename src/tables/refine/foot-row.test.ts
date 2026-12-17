/** A last row drawn under some columns only joins its grid (family « last row past the frame »,
 *  `../families/foot-row-past-frame.ts`, 17/12/2026, 55-PA p28). */
import type { ClassifiedLine } from "doc-ir/internal";
import { describe, expect, it } from "vitest";

import { withFootRowPastFrame } from "./foot-row";

/** 55-PA p28, simplified: three columns, three rows of 10 pt, the middle column a row longer. */
const grid = { colBoundaries: [0, 100, 200, 300], rowBoundaries: [130, 120, 110, 100] };
const across = (y: number): ClassifiedLine => ({ orientation: "horizontal", y, xMin: 0, xMax: 300, thickness: 0.5 });
const vertical = (x: number, yMin: number): ClassifiedLine => ({
  orientation: "vertical",
  x,
  yMin,
  yMax: 130,
  thickness: 0.5,
});
const frame: ClassifiedLine[] = [
  ...[130, 120, 110, 100].map(across),
  vertical(0, 100),
  vertical(100, 90),
  vertical(200, 90),
  vertical(300, 100),
  { orientation: "horizontal", y: 90, xMin: 100, xMax: 200, thickness: 0.5 },
];
const word = (text: string, x: number, y: number) => ({ text, x, y, width: 20, height: 8 });

describe("withFootRowPastFrame", () => {
  it("a row framed under the middle column, its text inside: the grid gets it", () => {
    // FAILS WITH (17/12/2026): Cannot find module './foot-row' — « 22.4 0 » leaked into the paragraph below.
    expect(withFootRowPastFrame(grid, [word("22.4", 110, 92)], frame).rowBoundaries).toEqual([130, 120, 110, 100, 90]);
  });

  it("no text in the frame, or text beside it: the grid stays", () => {
    expect(withFootRowPastFrame(grid, [], frame).rowBoundaries).toEqual([130, 120, 110, 100]);
    const beside = [word("22.4", 110, 92), word("3.3", 10, 92)];
    expect(withFootRowPastFrame(grid, beside, frame).rowBoundaries).toEqual([130, 120, 110, 100]);
  });

  it("the frame not closed at its foot, or a single vertical: the grid stays", () => {
    const open = frame.slice(0, -1);
    expect(withFootRowPastFrame(grid, [word("22.4", 110, 92)], open).rowBoundaries).toEqual([130, 120, 110, 100]);
    const single = frame.filter((line) => !(line.orientation === "vertical" && line.x === 200));
    expect(withFootRowPastFrame(grid, [word("22.4", 110, 92)], single).rowBoundaries).toEqual([130, 120, 110, 100]);
  });

  it("verticals running far deeper than a row: the grid stays", () => {
    const deep = frame.map((line) =>
      line.orientation === "vertical" && line.yMin === 90
        ? { ...line, yMin: 60 }
        : line.orientation === "horizontal" && line.y === 90
          ? { ...line, y: 60 }
          : line,
    );
    expect(withFootRowPastFrame(grid, [word("22.4", 110, 92)], deep).rowBoundaries).toEqual([130, 120, 110, 100]);
  });
});
