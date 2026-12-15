/** The facts of painted shapes on synthetic groups, after 05-libya p3 (15/12/2026). Each case has a failure value
 *  distinct from the expected one. */
import { describe, expect, it } from "vitest";

import { PAINTED_SHAPES } from "./painted-shapes";
import { pictureFactsOf, type PictureMark } from "./picture-facts";

const mark = (kind: PictureMark["kind"], xMin: number, yMin: number, xMax: number, yMax: number): PictureMark => ({
  kind,
  xMin,
  yMin,
  xMax,
  yMax,
});

/** One Word shape of 05-libya p3 (« Organization »): its glow, its shadow, its fill, its text box. */
const wordShape = (dx: number): PictureMark[] => [
  mark("image", 191 + dx, 77.4, 287 + dx, 106.4),
  mark("image", 191.9 + dx, 81.7, 286.3 + dx, 102),
  mark("fill", 194.8 + dx, 82.3, 283.7 + dx, 104.3),
  mark("image", 195.2 + dx, 86.3, 283.3 + dx, 100.2),
];

describe("pictureFactsOf", () => {
  it("counts a shape's glow, shadow and text box as on it", () => {
    // Failure value under the first rule (a picture must contain its fill): « wrapping: 1, insideShapes: 1 ».
    expect(pictureFactsOf(wordShape(0))).toEqual({ pictures: 3, wrapping: 3, insideShapes: 0 });
  });

  it("counts an arrow's shadow 12.1 pt past it (05-libya p3)", () => {
    const facts = pictureFactsOf([mark("image", 85, 3, 198.2, 95.3), mark("fill", 95.9, 15.1, 195.3, 93.5)]);
    expect(facts.wrapping).toBe(1);
  });

  it("counts a picture inside a shape a picture is on, far from its sides", () => {
    const facts = pictureFactsOf([...wordShape(0), mark("image", 230, 90, 240, 95)]);
    expect(facts).toEqual({ pictures: 4, wrapping: 3, insideShapes: 1 });
  });

  it("counts no picture on a shape smaller than an arrow's head, nor far from every shape", () => {
    const facts = pictureFactsOf([
      mark("image", 0, 0, 5, 5),
      mark("fill", 1, 1, 4, 3),
      mark("image", 100, 100, 200, 200),
      mark("fill", 130, 130, 170, 170),
    ]);
    expect(facts).toEqual({ pictures: 2, wrapping: 0, insideShapes: 0 });
  });
});

describe("the family of painted shapes", () => {
  it("holds two Word shapes, and one loose shadow the page cut", () => {
    const group = [...wordShape(0), ...wordShape(150), mark("image", 226.2, 3.7, 250.6, 17.9)];
    expect(PAINTED_SHAPES.applies(pictureFactsOf(group))).toBe(true);
  });

  it("does not hold two loose pictures beside the shapes (photographs)", () => {
    const group = [...wordShape(0), mark("image", 0, 0, 60, 60), mark("image", 0, 120, 60, 180)];
    // Failure value without the bound: true, two photographs drawn into a diagram.
    expect(PAINTED_SHAPES.applies(pictureFactsOf(group))).toBe(false);
  });

  it("does not hold one picture on one shape (a framed photograph)", () => {
    const group = [mark("image", 10, 10, 90, 90), mark("fill", 8, 8, 92, 92)];
    expect(PAINTED_SHAPES.applies(pictureFactsOf(group))).toBe(false);
  });
});
