import { describe, expect, it } from "vitest";
import { cellBarFactsOf, cellBarFamilyOf } from "./index";

const segment = (xMin: number, xMax: number, color: string) => ({ xMin, xMax, yMin: 618, yMax: 627, color });

describe("level bar in a cell (17/12/2026)", () => {
  it("takes 30-Bulletin's Français bar: three colours side by side, half its cell, no word", () => {
    // FAILS WITH (before the family): the fixture test, « expected [ +0, +0, +0 ] to deeply equal [ 1, 1, 1 ] ».
    const facts = cellBarFactsOf(
      [segment(239.8, 269.8, "#008000"), segment(269.8, 329.8, "#ffd900"), segment(329.8, 384.8, "#f70a0a")],
      299,
      0,
    );
    expect(cellBarFamilyOf(facts)?.name).toBe("level bar in a cell");
  });

  it("leaves a shaded cell: one fill of one colour, the cell's width", () => {
    expect(cellBarFamilyOf(cellBarFactsOf([segment(236, 535, "#d9d9d9")], 299, 0))).toBeUndefined();
  });

  it("leaves a cell holding a word, and segments apart", () => {
    const bar = [segment(239.8, 269.8, "#008000"), segment(269.8, 329.8, "#ffd900")];
    expect(cellBarFamilyOf(cellBarFactsOf(bar, 299, 1))).toBeUndefined();
    const apart = [segment(239.8, 269.8, "#008000"), segment(275, 329.8, "#ffd900")];
    expect(cellBarFamilyOf(cellBarFactsOf(apart, 299, 0))).toBeUndefined();
  });
});
