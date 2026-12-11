/** The chart-ink answers of `./figure-frames.ts`, asked once per box and size. Synthetic marks. */
import { describe, expect, it } from "vitest";

import { chartInkOver } from "./figure-frames";

describe("chartInkOver: one answer per box and text size (review 10/12/2026)", () => {
  it("answers 10 000 runs of one size inside one frame of 2 000 marks in a few milliseconds", () => {
    const marks = Array.from({ length: 2000 }, (_, i) => ({ kind: "stroke", xMin: 0, xMax: 10, yMin: i, yMax: i }));
    const frame = { xMin: 0, xMax: 100, yMin: 0, yMax: 3000 };
    const hasChartInk = chartInkOver(marks);
    const started = performance.now();
    for (let run = 0; run < 10_000; run++) hasChartInk(frame, 9);
    // Failure value: 20 million mark reads, a quarter of a second or more.
    expect(performance.now() - started).toBeLessThan(40);
  });
});

describe("chartInkOver: a shaded cell of a detected table is never a bar (11/12/2026)", () => {
  // dgf-0ae56b31d68a p4 (private bench), in production since 4.10.0: the grey header cell « Comparaison », two lines of
  // 7.6 pt text in 27.7 pt, is taller than three times its text, so it read as a bar; the table and its title were
  // published as a picture. Its four edges lie on the lines of the table the detector built.
  const grid = { colBoundaries: [52, 236.2, 300, 544.3], rowBoundaries: [790.4, 768.6, 740.9, 700] };
  const table = { xMin: 52, xMax: 544.3, yMin: 700, yMax: 790.4 };
  const fill = (xMin: number, xMax: number, yMin: number, yMax: number) => ({
    kind: "fill",
    xMin,
    xMax,
    yMin,
    yMax,
    shapes: [
      [
        { x: xMin, y: yMin },
        { x: xMax, y: yMin },
        { x: xMax, y: yMax },
        { x: xMin, y: yMax },
      ],
    ],
  });
  const headerCell = fill(52.5, 236.2, 740.9, 768.6);

  it("the header cell on the table's lines is no chart ink; without the grid it was", () => {
    expect(chartInkOver([headerCell])(table, 7.6)).toBe(true);
    expect(chartInkOver([headerCell], [grid], [{ x: 78, y: 754 }])(table, 7.6)).toBe(false);
  });

  it("a bar off the table's lines stays chart ink", () => {
    expect(chartInkOver([fill(100, 120, 705, 760)], [grid])(table, 7.6)).toBe(true);
  });

  // Review of 11/12/2026 (medium): the detector lets the sides of filled rectangles vote table lines, so the bars of a
  // chart can make a « table » whose lines frame each bar. A shaded cell HOLDS its text; a bar holds none.
  // 11/12/2026: the lines are searched by halves, columns rising and rows falling; every line of a wide grid is found.
  it("a fill on any line of a grid of 40 columns and 40 rows is found, in both orders", () => {
    const wide = {
      colBoundaries: Array.from({ length: 40 }, (_, i) => 10 * i),
      rowBoundaries: Array.from({ length: 40 }, (_, i) => 800 - 10 * i),
    };
    const whole = { xMin: 0, xMax: 400, yMin: 400, yMax: 800 };
    for (let i = 0; i < 36; i += 1) {
      const cell = fill(10 * i + 0.5, 10 * i + 10, 800 - 10 * (i + 1) - 30, 800 - 10 * i - 0.5);
      expect(chartInkOver([cell], [wide], [{ x: 10 * i + 5, y: 800 - 10 * i - 5 }])(whole, 1)).toBe(false);
    }
    expect(chartInkOver([fill(5, 15, 405, 795)], [wide], [{ x: 10, y: 600 }])(whole, 1)).toBe(true);
  });

  // The same page draws its table's borders as filled rectangles 0.7 pt wide, one row high, on the table's lines.
  it("a fill at most a rule's thickness across, on the table's lines, is a ruling, text or not", () => {
    const border = fill(235.5, 236.2, 740.9, 768.6);
    expect(chartInkOver([border], [], [])(table, 7.6)).toBe(true);
    expect(chartInkOver([border], [grid], [])(table, 7.6)).toBe(false);
  });

  it("a fill on the table's lines that holds no text stays chart ink; holding a text, it is a cell", () => {
    const label = { x: 78, y: 754 };
    expect(chartInkOver([headerCell], [grid], [])(table, 7.6)).toBe(true);
    expect(chartInkOver([headerCell], [grid], [label])(table, 7.6)).toBe(false);
  });
});
