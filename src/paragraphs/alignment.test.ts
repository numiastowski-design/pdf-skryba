/** The alignment of a block, read from the geometry of its lines against their container (`./alignment.ts`). A
 *  comparison, not a threshold: each case below names the value it would take if the rule were missing or wrong. */
import { describe, expect, it } from "vitest";

import { alignmentOf, alignmentReader, type AlignedLine } from "./alignment";

const CONTAINER = { left: 0, right: 100 };
const line = (left: number, right: number): AlignedLine => ({ left, right, text: "words" });

describe("the alignment of a block, measured against its container", () => {
  it("a line whose centre sits on the container's centre is centred", () => {
    // Failure value: undefined (no alignment read).
    expect(alignmentOf([line(40, 60)], CONTAINER, [])).toBe("center");
  });

  it("a line against the container's right edge is set right", () => {
    // gapRight 0 < gapLeft 70 and < centre offset 35. Failure value: undefined.
    expect(alignmentOf([line(70, 100)], CONTAINER, [])).toBe("right");
  });

  it("a line against the container's left edge is left: no alignment written", () => {
    // Failure value: « center » or « right » if the comparison were inverted.
    expect(alignmentOf([line(0, 30)], CONTAINER, [])).toBeUndefined();
  });

  it("a tie is left: a centre offset equal to the right gap makes neither centre nor right", () => {
    // Line 30 → 90: gapLeft 30, gapRight 10, centre offset 10. Strict comparisons: a non-strict one gives « center ».
    expect(alignmentOf([line(30, 90)], CONTAINER, [])).toBeUndefined();
  });

  it("a full-width justified line is left (05-libya p1, body area 56.7 → 397.0)", () => {
    // Both gaps 0 and centre offset 0: nothing is strictly smaller. Failure value: « center » with a non-strict test.
    expect(alignmentOf([line(56.7, 397.0)], { left: 56.7, right: 397.0 }, [])).toBeUndefined();
    expect(alignmentOf([line(56.7, 396.6)], { left: 56.7, right: 397.0 }, [])).toBeUndefined();
  });

  it("a block is centred only when EVERY line is centred", () => {
    // 05-libya p1, « Faculty of … University, » then « Turkey »: both centred in the body area.
    expect(alignmentOf([line(61.7, 391.9), line(210.9, 242.8)], { left: 56.7, right: 397.0 }, [])).toBe("center");
    // One full line under a centred one: the block is not centred. Failure value: « center » (first line decides).
    expect(alignmentOf([line(40, 60), line(0, 100)], CONTAINER, [])).toBeUndefined();
  });

  it("a block is set right only when EVERY line is set right", () => {
    // No leader dots on these lines: the family « table of contents line » does not refuse them
    // (`./alignment-families/table-of-contents-line.ts`).
    expect(alignmentOf([line(70, 100), line(60, 100)], CONTAINER, [])).toBe("right");
    // A right line above a centred one: neither. Failure value: « right ».
    expect(alignmentOf([line(70, 100), line(40, 60)], CONTAINER, [])).toBeUndefined();
  });

  it("a line not contained in its container gives its block no alignment (abstain)", () => {
    // Body area 72 → 540. Line 45 → 575 overflows both sides: gap left -27, gap right -35, centre offset 4. Failure
    // value: « right » (a negative gap beats every distance).
    expect(alignmentOf([line(45, 575)], { left: 72, right: 540 }, [])).toBeUndefined();
    // Line 72 → 545 overflows on the right by 5: failure value « right ».
    expect(alignmentOf([line(72, 545)], { left: 72, right: 540 }, [])).toBeUndefined();
    // One overflowing line in a block of right-set lines: failure value « right ».
    expect(alignmentOf([line(70, 100), line(60, 101)], CONTAINER, [])).toBeUndefined();
  });

  it("an overflow smaller than SAME_LINE_PT counts as contained; from SAME_LINE_PT on, the block abstains", () => {
    // 07-gba p1, page number « 1 » 533.7 → 540.1 in the body area 72.0 → 539.7: out by 0.4 pt. Failure value: undefined.
    expect(alignmentOf([line(533.7, 540.1)], { left: 72.0, right: 539.7 }, [])).toBe("right");
    // 38-SOP p4, running header 152 → 539 in 56.7 → 537.3: out by 1.7 pt. Failure value: « right », with no bound.
    expect(alignmentOf([line(152, 539)], { left: 56.7, right: 537.3 }, [])).toBeUndefined();
    // 14-policing FR p35, heading 72 → 561.1 in 72.0 → 540.3: out by 20.8 pt. Failure value: « right ».
    expect(alignmentOf([line(72, 561.1)], { left: 72.0, right: 540.3 }, [])).toBeUndefined();
    // Exactly SAME_LINE_PT out on the right: the bound is strict. Failure value: « right », with a non-strict bound.
    expect(alignmentOf([line(70, 101)], CONTAINER, [])).toBeUndefined();
  });

  it("no container, or no line: no alignment (abstain)", () => {
    expect(alignmentOf([line(40, 60)], undefined, [])).toBeUndefined();
    expect(alignmentOf([], CONTAINER, [])).toBeUndefined();
  });
});

describe("the alignment of a block read among the lines of its segment", () => {
  // 55-PA p3, container 30.8 → 580.9: prose the general rule leaves left (« collects, stores, … » 72 → 411.4), a
  // one-line paragraph near the container's centre (« The Privacy Act (PA) protects … » 72 → 537.9), the running header.
  const AREA = { left: 30.8, right: 580.9 };
  const segment = [line(189, 420.5), line(72, 537.9), line(72, 411.4)];
  const read = alignmentReader(segment, () => AREA)!;

  it("a one-line block on the left edge of an uncentred line of its segment is not centred", () => {
    // Failure value: « center » (the general rule alone).
    expect(read([line(72, 537.9)])).toBeUndefined();
  });

  it("a one-line block no uncentred line shares an edge with stays centred", () => {
    // Failure value: undefined.
    expect(read([line(189, 420.5)])).toBe("center");
  });

  it("a line the general rule calls centred lends no edge: alone, the 72 → 537.9 line stays centred", () => {
    // Failure value: undefined, if every line of the segment lent its edge.
    expect(alignmentReader([line(72, 537.9)], () => AREA)!([line(72, 537.9)])).toBe("center");
  });

  it("no container reader: no alignment reader", () => {
    // Failure value: a reader.
    expect(alignmentReader(segment, undefined)).toBeUndefined();
  });

  it("no container: no alignment", () => {
    expect(alignmentReader(segment, () => undefined)!([line(189, 420.5)])).toBeUndefined();
  });
});
