/** The finished page read from the crop marks (`sd-3776780` p7: marks 26.3 pt in on a 472 x 648 page). */
import { describe, expect, it } from "vitest";

import { findTrimBox, isOutsideTrim, withTrimRemovals } from "./pdf-trim-marks";
import type { PdfTextRun } from "../extractor/pdf-source";
import type { VisibleMark } from "../extractor/pdf-visible-marks";

const stroke = (xMin: number, xMax: number, yMin: number, yMax: number): VisibleMark => ({
  kind: "stroke",
  xMin,
  xMax,
  yMin,
  yMax,
});
const page = { width: 472.2, height: 648, bottom: 0 };
// The eight marks of `sd-3776780` p7, as `walkPage` gives them.
const marks = [
  stroke(0, 15, 621.6, 621.6),
  stroke(457.2, 472.2, 621.6, 621.6),
  stroke(0, 15, 26.3, 26.3),
  stroke(457.2, 472.2, 26.3, 26.3),
  stroke(26.3, 26.3, 633, 648),
  stroke(26.3, 26.3, 0, 15),
  stroke(445.9, 445.9, 633, 648),
  stroke(445.9, 445.9, 0, 15),
];
const run = (text: string, x: number, y: number, width: number) =>
  ({ text, x, y, width, height: 6.4, fontSize: 6.4 }) as PdfTextRun;

describe("findTrimBox", () => {
  it("reads the finished page from the four corners' marks", () => {
    // Failure value: undefined (no reading of the marks).
    expect(findTrimBox(marks, page)).toEqual({ xMin: 26.3, xMax: 445.9, yMin: 26.3, yMax: 621.6 });
  });

  it("abstains when one corner lacks its mark: two readings of each edge must agree", () => {
    expect(findTrimBox(marks.slice(1), page)).toBeUndefined();
  });

  it("abstains when two corners disagree on an edge", () => {
    const moved = marks.map((mark, index) => (index === 5 ? stroke(30, 30, 0, 15) : mark));
    expect(findTrimBox(moved, page)).toBeUndefined();
  });

  it("takes no short rule of the page for a mark: a table's strokes inside the page change nothing", () => {
    const withRules = [...marks, stroke(100, 160, 300, 300), stroke(200, 200, 300, 360)];
    expect(findTrimBox(withRules, page)).toEqual({ xMin: 26.3, xMax: 445.9, yMin: 26.3, yMax: 621.6 });
  });

  it("finds nothing on a page without marks", () => {
    expect(findTrimBox([stroke(54.7, 417.5, 587, 587)], page)).toBeUndefined();
  });
});

describe("isOutsideTrim", () => {
  const trim = { xMin: 26.3, xMax: 445.9, yMin: 26.3, yMax: 621.6 };

  it("the end of a hidden neighbour column, peeking past the bleed clip, lies outside (`sd-3776780` p7, « e »)", () => {
    expect(isOutsideTrim(run("e", 11, 138, 3.8), trim)).toBe(true);
  });

  it("a word of the page, or one that straddles the trim line, stays", () => {
    expect(isOutsideTrim(run("Antoinette).", 46.7, 138, 40), trim)).toBe(false);
    expect(isOutsideTrim(run("bleed", 20, 300, 10), trim)).toBe(false);
  });
});

describe("withTrimRemovals", () => {
  it("adds the text dropped outside the trim to the deliberate removals, per page and in all", () => {
    // Failure value: the layout's removals alone (the trimmed text counted lost by the controls).
    const laid = { deliberateRemovals: ["a"], deliberateRemovalsByPage: [["a"], []], pages: 2 };
    expect(withTrimRemovals(laid, [[], ["slug"]])).toEqual({
      deliberateRemovals: ["a", "slug"],
      deliberateRemovalsByPage: [["a"], ["slug"]],
      pages: 2,
    });
  });
});
