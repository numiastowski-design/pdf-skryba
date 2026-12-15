/** The reading by shapes on a synthetic page after 05-libya p3 and p4 (15/12/2026): two Word shapes, each with its
 *  glow and its shadow as pictures. Each case has a failure value distinct from the expected one. */
import { describe, expect, it } from "vitest";

import { findShapeFigures } from "./shape-figures";
import type { FigureMark, FigureRun } from "./vector-figures";

const PAGE = { width: 453.6, height: 680.4 };

const fill = (xMin: number, yMin: number, xMax: number, yMax: number, paintedAt: number): FigureMark => ({
  kind: "fill",
  xMin,
  yMin,
  xMax,
  yMax,
  color: "#cccccc",
  shapes: [
    [
      { x: xMin, y: yMin },
      { x: xMax, y: yMin },
      { x: xMax, y: yMax },
      { x: xMin, y: yMax },
    ],
  ],
  paintedAt,
});

const picture = (xMin: number, yMin: number, xMax: number, yMax: number, paintedAt: number): FigureMark => ({
  kind: "image",
  xMin,
  yMin,
  xMax,
  yMax,
  name: `Image${String(paintedAt)}`,
  paintedAt,
});

/** A Word shape painted from `at` on: its glow, its shadow, its fill. */
const shape = (xMin: number, yMin: number, at: number): FigureMark[] => [
  picture(xMin - 4, yMin - 5, xMin + 92, yMin + 24, at),
  picture(xMin - 3, yMin - 1, xMin + 91, yMin + 20, at + 1),
  fill(xMin, yMin, xMin + 89, yMin + 22, at + 2),
];

const run = (text: string, x: number, y: number, paintedAt: number, over: Partial<FigureRun> = {}): FigureRun => ({
  text,
  x,
  y,
  width: text.length * 4,
  fontSize: 9,
  isLabel: false,
  isRotated: false,
  paintedAt,
  ...over,
});

/** Two shapes that touch, 05-libya p3's « Organization » and « Organization design and change ». */
const MARKS = [...shape(195, 82, 10), ...shape(195, 50, 20)];

describe("findShapeFigures", () => {
  it("draws two touching Word shapes with their words", () => {
    const figures = findShapeFigures([run("Organization", 213, 90, 30), run("change", 227, 55, 31)], MARKS, PAGE);
    // Failure value before the reading by shapes: no figure, the reading by labels refuses a picture.
    expect(figures.map((figure) => figure.runs.map((r) => r.text))).toEqual([["Organization", "change"]]);
    expect(figures[0]!.marks).toHaveLength(6);
  });

  it("leaves to the page a word painted before the drawing, under it (05-libya p3's page number)", () => {
    const figures = findShapeFigures([run("3", 224, 75, 5), run("Organization", 213, 90, 30)], MARKS, PAGE);
    // Failure value: « 3 » among the figure's words, taken out of the page's text.
    expect(figures.map((figure) => figure.runs.map((r) => r.text))).toEqual([["Organization"]]);
  });

  it("refuses a group holding prose, or a rotated word", () => {
    const prose = run("one two three four five six seven eight nine ten eleven twelve", 196, 60, 30);
    expect(findShapeFigures([prose], MARKS, PAGE)).toEqual([]);
    expect(findShapeFigures([run("Organization", 213, 90, 30, { isRotated: true })], MARKS, PAGE)).toEqual([]);
  });

  it("refuses a group without words, and one whose fill lost its curves", () => {
    expect(findShapeFigures([], MARKS, PAGE)).toEqual([]);
    const curved = MARKS.map((mark) => (mark.kind === "fill" ? { ...mark, isCurved: true as const } : mark));
    expect(findShapeFigures([run("Organization", 213, 90, 30)], curved, PAGE)).toEqual([]);
  });

  it("draws nothing for shapes without pictures", () => {
    const bare = MARKS.filter((mark) => mark.kind !== "image");
    expect(findShapeFigures([run("Organization", 213, 90, 30)], bare, PAGE)).toEqual([]);
  });
});
