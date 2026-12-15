/** The families of alignment on their measured facts (`./index.ts`), and through the general rule
 *  (`../alignment.ts#alignmentOf`), which they veto. Each case names its failure value, distinct from the expected one. */
import { describe, expect, it } from "vitest";

import { alignmentOf } from "../alignment";
import { refusingFamilyOf } from "./index";

const line = (left: number, right: number): { left: number; right: number } => ({ left, right });

describe("family « table of contents line »: never right", () => {
  // 02-policing p4, body area 72.0 → 540.2: « 3.1 Data Cleaning, Validation, … 30 » runs 84 → 539.7.
  const AREA = { left: 72.0, right: 540.2 };

  it("a line wider than its left gap is no right candidate", () => {
    // Gap left 12, width 455.7. Failure value: « right » (gap right 0.5 < gap left 12 < centre offset).
    expect(alignmentOf([line(84, 539.7)], AREA)).toBeUndefined();
    expect(refusingFamilyOf("right", { lines: [line(84, 539.7)], container: AREA })?.name).toBe(
      "table of contents line",
    );
  });

  it("a line narrower than its left gap stays right (10-lpc p2, « Date: 13 July 2026 »)", () => {
    // 10-lpc p2, body area 49.6 → 523.6: gap left 367.2, width 100.2. Failure value: undefined, if the comparison
    // were inverted.
    const area = { left: 49.6, right: 523.6 };
    expect(alignmentOf([line(362.8, 517), line(416.8, 517)], area)).toBe("right");
    expect(refusingFamilyOf("right", { lines: [line(416.8, 517)], container: area })).toBeUndefined();
  });

  it("a tie between gap and width is no right candidate: the gap must be WIDER", () => {
    // Container 0 → 100, line 50 → 100: gap left 50, width 50. Failure value: « right » with a non-strict test.
    expect(alignmentOf([line(50, 100)], { left: 0, right: 100 })).toBeUndefined();
  });

  it("refuses only « right »: a centred line is none of its business", () => {
    // Failure value: the family named, if it refused every alignment.
    expect(refusingFamilyOf("center", { lines: [line(10, 90)], container: { left: 0, right: 100 } })).toBeUndefined();
  });
});

describe("family « lines sharing an edge »: a block of two lines or more is centred, or set right, on itself", () => {
  // 55-PA p3, container 30.8 → 580.9: « the unauthorized use … » 72 → 530.7, then « institution. It also … » 72 → 526.6.
  const AREA = { left: 30.8, right: 580.9 };

  it("two lines sharing a left edge are not centred, even when each is centred in its container", () => {
    // Centre difference 2.05 > left difference 0. Failure value: « center » (each centre offset < both gaps).
    expect(alignmentOf([line(72, 530.7), line(72, 526.6)], AREA)).toBeUndefined();
    expect(refusingFamilyOf("center", { lines: [line(72, 530.7), line(72, 526.6)], container: AREA })?.name).toBe(
      "lines sharing an edge",
    );
  });

  it("two lines centred on each other stay centred (05-libya p1, « Faculty … University, » / « Turkey »)", () => {
    // Centre difference 0.05 < left 149.2 and right 149.1. Failure value: undefined.
    expect(alignmentOf([line(61.7, 391.9), line(210.9, 242.8)], { left: 56.7, right: 397.0 })).toBe("center");
  });

  it("two lines whose right edges agree worse than their centres are not set right", () => {
    // Container 0 → 100, lines 70 → 98 and 72 → 100: each right on its own (gap left 70 and 72 > width 28); right
    // difference 2 = left difference 2, centre difference 2: not strictly better. Failure value: « right ».
    expect(alignmentOf([line(70, 98), line(72, 100)], { left: 0, right: 100 })).toBeUndefined();
  });

  it("two lines sharing a right edge stay set right", () => {
    // Right difference 0 < left 10 and centre 5. Failure value: undefined.
    expect(alignmentOf([line(70, 100), line(60, 100)], { left: 0, right: 100 })).toBe("right");
  });

  it("a single line is none of its business: the general rule judges it", () => {
    // Failure value: the family named for a block of one line.
    expect(refusingFamilyOf("center", { lines: [line(72, 530.7)], container: AREA })).toBeUndefined();
  });
});
