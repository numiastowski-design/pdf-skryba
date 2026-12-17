/** A stroke that shades a cell reaches the grid as the edges of the area it paints, like a fill; any other stroke keeps
 *  its centre line (family « cell shaded by a stroke », `../families/cell-shading-stroke.ts`, 17/12/2026). Read through
 *  the page walk, on hand-written operators: the family needs the page's rules. */
import { describe, expect, it } from "vitest";

import { PAGE_SIGNAL_RULES } from "../../extractor/pdf-open";
import { walkPage } from "./page-walk";

type Op = { operator: string; operands: unknown };
const width = (value: number): Op => ({ operator: "setLineWidth", operands: [value] });
const stroke = (x1: number, y1: number, x2: number, y2: number): Op => ({
  operator: "constructPath",
  operands: {
    paintOperator: 0,
    paint: "stroke",
    subpaths: [
      [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ],
    ],
  },
});
const segmentsOf = (ops: Op[]) =>
  walkPage(PAGE_SIGNAL_RULES, ops, 600, 800).segments.map(({ x1, y1, x2, y2, thickness }) =>
    [x1, y1, x2, y2, thickness].map((value) => Math.round((value ?? 0) * 100) / 100),
  );

/** The rules of the cell « N° d'échéance » of 47-GrandSoissons p32: x 56.94 to 127.42, y 367.7 to 405.4, 0.2 pt. */
const cellRules: Op[] = [
  width(0.2),
  stroke(56.94, 367.7, 56.94, 405.4),
  stroke(127.42, 367.7, 127.42, 405.4),
  stroke(56.94, 367.7, 127.42, 367.7),
  stroke(56.94, 405.4, 127.42, 405.4),
];

describe("a stroke that shades a cell", () => {
  it("a standing stroke 70.5 pt wide between two rules becomes the four edges of the cell (47 p32)", () => {
    // FAILS WITH (17/12/2026, main before fix/simple-tables): expected [ Array(1) ] to deeply equal [ [ 56.94, 367.7,
    // 56.94, …(2) ], …(3) ] — the stroke's centre line, x = 92.18, cut the header cell « N° d'échéance » in two.
    const segments = segmentsOf([...cellRules, width(70.48), stroke(92.18, 367.7, 92.18, 405.4)]);
    expect(segments.slice(4)).toEqual([
      [56.94, 367.7, 56.94, 405.4, 37.7],
      [127.42, 367.7, 127.42, 405.4, 37.7],
      [56.94, 367.7, 127.42, 367.7, 37.7],
      [56.94, 405.4, 127.42, 405.4, 37.7],
    ]);
  });

  it("the same stroke with no rule along its sides keeps its centre line: it shades no cell", () => {
    // FAILS WITH (17/12/2026, the general rule of fix/simple-tables, width alone): expected [ [ 56.94, 367.7, 56.94,
    // …(2) ], …(3) ] to deeply equal [ Array(1) ] — a bar drawn thick became a closed box.
    expect(segmentsOf([width(70.48), stroke(92.18, 367.7, 92.18, 405.4)])).toEqual([
      [92.18, 367.7, 92.18, 405.4, 70.48],
    ]);
  });

  it("a stroke ruled on one side only keeps its centre line", () => {
    // FAILS WITH (17/12/2026, same rule): expected [ [ 56.94, 367.7, 56.94, …(2) ], …(3) ] to deeply equal [ Array(1) ].
    const oneSide = [width(0.2), stroke(56.94, 367.7, 56.94, 405.4), width(70.48), stroke(92.18, 367.7, 92.18, 405.4)];
    expect(segmentsOf(oneSide).slice(1)).toEqual([[92.18, 367.7, 92.18, 405.4, 70.48]]);
  });

  it("a line drawn thick, a legend sample 2.25 pt wide (06-sshrcs p49), keeps its centre line", () => {
    expect(segmentsOf([width(2.25), stroke(148.74, 516.05, 167.94, 516.05)])).toEqual([
      [148.74, 516.05, 167.94, 516.05, 2.25],
    ]);
  });

  it("a slanted wide stroke, and a lying one ruled on both sides", () => {
    expect(segmentsOf([width(80), stroke(0, 0, 50, 50)])).toEqual([[0, 0, 50, 50, 80]]);
    const lying = [
      width(0.2),
      stroke(10, 85, 110, 85),
      stroke(10, 115, 110, 115),
      width(30),
      stroke(10, 100, 110, 100),
    ];
    expect(segmentsOf(lying).slice(2)).toEqual([
      [10, 85, 10, 115, 30],
      [110, 85, 110, 115, 30],
      [10, 85, 110, 85, 30],
      [10, 115, 110, 115, 30],
    ]);
  });
});
