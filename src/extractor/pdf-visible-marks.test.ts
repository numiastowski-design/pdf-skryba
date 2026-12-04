/** The VISIBLE marks of a page (`walkPage(...).visible`): what a reader's eye sees painted, inside its clip, for the page
 *  columns (`layout/page-columns.ts`). Each case has a failure value distinct from the expected one. */
import { describe, expect, it } from "vitest";

import { walkPage } from "./pdf-table-detector";

type Op = { operator: string; operands: unknown };
const square = (x: number, y: number, w: number, h: number) => [
  [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
    { x, y },
  ],
];
const path = (paint: string | undefined, x: number, y: number, w: number, h: number, clip?: true): Op => ({
  operator: "constructPath",
  operands: {
    paintOperator: 0,
    ...(paint === undefined ? {} : { paint }),
    subpaths: square(x, y, w, h),
    minMax: [x, y, x + w, y + h],
    ...(clip ? { clip } : {}),
  },
});
const fillColour = (hex: string): Op => ({ operator: "setFillRGBColor", operands: [hex] });
const alpha = (key: "ca" | "CA", value: number): Op => ({ operator: "setGState", operands: [[[key, value]]] });
const cm = (a: number, d: number, e: number, f: number): Op => ({
  operator: "transform",
  operands: { a, b: 0, c: 0, d, e, f },
});
const image: Op = { operator: "paintImageXObject", operands: ["img"] };
const save: Op = { operator: "save", operands: null };
const restore: Op = { operator: "restore", operands: null };
const round = (marks: { xMin: number; xMax: number; yMin: number; yMax: number; kind: string }[]) =>
  marks.map((m) => [m.kind, Math.round(m.xMin), Math.round(m.yMin), Math.round(m.xMax), Math.round(m.yMax)]);
const visibleOf = (ops: Op[], isLayerVisible?: (group: unknown) => boolean) =>
  round(walkPage(ops, 600, 800, isLayerVisible).visible);

describe("walkPage: the visible marks of a page (04/12/2026, page columns)", () => {
  it("a coloured fill is one mark, its box", () => {
    expect(visibleOf([fillColour("#ff0000"), path("fill", 10, 20, 100, 50)])).toEqual([["fill", 10, 20, 110, 70]]);
  });

  it("a white fill and a fill at opacity 0 leave nothing visible", () => {
    // Failure value: two fill marks.
    expect(visibleOf([fillColour("#ffffff"), path("fill", 10, 20, 100, 50)])).toEqual([]);
    expect(visibleOf([alpha("ca", 0), path("fill", 10, 20, 100, 50)])).toEqual([]);
  });

  it("a fill over most of the page is the paper, not a mark", () => {
    expect(visibleOf([fillColour("#eeeeee"), path("fill", 0, 0, 600, 800)])).toEqual([]);
  });

  it("a stroked rectangle shows its four sides, never the area it encloses", () => {
    const marks = visibleOf([path("stroke", 10, 20, 100, 50)]);
    // Failure value: one mark 10..110 x 20..70.
    expect(marks).toHaveLength(4);
    expect(
      marks.every(([, x0, y0, x1, y1]) => (x1 as number) - (x0 as number) < 1 || (y1 as number) - (y0 as number) < 1),
    ).toBe(true);
  });

  it("an image is cut to its clip: only what shows counts", () => {
    const ops = [path("endPath", 50, 50, 100, 100, true), cm(300, 300, 0, 0), image];
    // Failure value: ["image", 0, 0, 300, 300] (the placement box).
    expect(visibleOf(ops)).toEqual([["image", 50, 50, 150, 150]]);
  });

  it("a path ended by `n` without `W` clips nothing", () => {
    expect(visibleOf([path("endPath", 50, 50, 100, 100), cm(300, 300, 0, 0), image])).toEqual([
      ["image", 0, 0, 300, 300],
    ]);
  });

  it("a clip set inside q…Q does not survive the Q", () => {
    const ops = [save, path("endPath", 50, 50, 10, 10, true), restore, cm(300, 300, 0, 0), image];
    expect(visibleOf(ops)).toEqual([["image", 0, 0, 300, 300]]);
  });

  it("`W f` paints its fill whole, then clips what follows", () => {
    const ops = [path("fill", 0, 0, 100, 100, true), cm(300, 300, 0, 0), image];
    expect(visibleOf(ops)).toEqual([
      ["fill", 0, 0, 100, 100],
      ["image", 0, 0, 100, 100],
    ]);
  });

  it("nothing painted in a switched-off layer is visible", () => {
    const layer: Op = { operator: "beginMarkedContentProps", operands: ["OC", "off"] };
    const emc: Op = { operator: "endMarkedContent", operands: null };
    expect(visibleOf([layer, path("fill", 10, 20, 100, 50), emc], (group) => group !== "off")).toEqual([]);
  });

  it("a stroke at stroke opacity 0 is not visible", () => {
    expect(visibleOf([alpha("CA", 0), path("stroke", 10, 20, 100, 50)])).toEqual([]);
  });

  it("a mark with non-finite coordinates is dropped", () => {
    const broken: Op = {
      operator: "constructPath",
      operands: {
        paintOperator: 0,
        paint: "fill",
        subpaths: [
          [
            { x: Number.NaN, y: 0 },
            { x: 5, y: 5 },
            { x: 0, y: 5 },
          ],
        ],
      },
    };
    expect(visibleOf([broken])).toEqual([]);
  });
});
