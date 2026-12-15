/** The alignment of a block, read from the geometry of its lines against their container (`./alignment.ts`). A
 *  comparison, not a threshold: each case below names the value it would take if the rule were missing or wrong. */
import { describe, expect, it } from "vitest";

import { alignmentOf } from "./alignment";

const CONTAINER = { left: 0, right: 100 };
const line = (left: number, right: number): { left: number; right: number } => ({ left, right });

describe("the alignment of a block, measured against its container", () => {
  it("a line whose centre sits on the container's centre is centred", () => {
    // Failure value: undefined (no alignment read).
    expect(alignmentOf([line(40, 60)], CONTAINER)).toBe("center");
  });

  it("a line against the container's right edge is set right", () => {
    // gapRight 0 < gapLeft 70 and < centre offset 35. Failure value: undefined.
    expect(alignmentOf([line(70, 100)], CONTAINER)).toBe("right");
  });

  it("a line against the container's left edge is left: no alignment written", () => {
    // Failure value: « center » or « right » if the comparison were inverted.
    expect(alignmentOf([line(0, 30)], CONTAINER)).toBeUndefined();
  });

  it("a tie is left: a centre offset equal to the right gap makes neither centre nor right", () => {
    // Line 30 → 90: gapLeft 30, gapRight 10, centre offset 10. Strict comparisons: a non-strict one gives « center ».
    expect(alignmentOf([line(30, 90)], CONTAINER)).toBeUndefined();
  });

  it("a full-width justified line is left (05-libya p1, body area 56.7 → 397.0)", () => {
    // Both gaps 0 and centre offset 0: nothing is strictly smaller. Failure value: « center » with a non-strict test.
    expect(alignmentOf([line(56.7, 397.0)], { left: 56.7, right: 397.0 })).toBeUndefined();
    expect(alignmentOf([line(56.7, 396.6)], { left: 56.7, right: 397.0 })).toBeUndefined();
  });

  it("a block is centred only when EVERY line is centred", () => {
    // 05-libya p1, « Faculty of … University, » then « Turkey »: both centred in the body area.
    expect(alignmentOf([line(61.7, 391.9), line(210.9, 242.8)], { left: 56.7, right: 397.0 })).toBe("center");
    // One full line under a centred one: the block is not centred. Failure value: « center » (first line decides).
    expect(alignmentOf([line(40, 60), line(0, 100)], CONTAINER)).toBeUndefined();
  });

  it("a block is set right only when EVERY line is set right", () => {
    // Each line narrower than its left gap (`./alignment-families/table-of-contents-line.ts`).
    expect(alignmentOf([line(70, 100), line(60, 100)], CONTAINER)).toBe("right");
    // A right line above a centred one: neither. Failure value: « right ».
    expect(alignmentOf([line(70, 100), line(40, 60)], CONTAINER)).toBeUndefined();
  });

  it("no container, or no line: no alignment (abstain)", () => {
    expect(alignmentOf([line(40, 60)], undefined)).toBeUndefined();
    expect(alignmentOf([], CONTAINER)).toBeUndefined();
  });
});
