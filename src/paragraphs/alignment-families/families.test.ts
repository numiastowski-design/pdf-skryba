/** The families of alignment on their measured facts (`./index.ts`), and through the general rule
 *  (`../alignment.ts#alignmentOf`), which they veto. Each case names its failure value, distinct from the expected one. */
import { describe, expect, it } from "vitest";

import { alignmentOf, type AlignedLine } from "../alignment";
import { refusingFamilyOf } from "./index";

const line = (left: number, right: number, text = "words"): AlignedLine => ({ left, right, text });
const NONE: readonly number[] = [];

describe("family « table of contents line »: a line with leader dots is never right", () => {
  // 02-policing p4, body area 72.0 → 540.2: « 3.1 Data Cleaning, Validation, …… 30 » runs 84 → 539.7.
  const AREA = { left: 72.0, right: 540.2 };
  const ENTRY = "3.1 Data Cleaning, Validation, and Quality Assurance ....................... 30";

  it("a line ending in leader dots and a page number is no right candidate", () => {
    // Failure value: « right » (gap right 0.5 < gap left 12 < centre offset).
    expect(alignmentOf([line(84, 539.7, ENTRY)], AREA, NONE)).toBeUndefined();
    expect(
      refusingFamilyOf("right", { lines: [line(84, 539.7, ENTRY)], container: AREA, uncentredLefts: NONE })?.name,
    ).toBe("table of contents line");
  });

  it("one line of the block with leader dots is enough (10-lpc p3, an entry wrapped over two lines)", () => {
    // Failure value: « right ».
    expect(
      alignmentOf(
        [
          line(83.1, 458, "Part E: Publicity Announcements, Transparency, Freedom of Information and"),
          line(83.1, 523, "Environmental Regulations ...................... 17"),
        ],
        { left: 49.6, right: 523.6 },
        NONE,
      ),
    ).toBeUndefined();
  });

  it("a leader of two dots is a leader (01-use_of_force p5: « … by Police .. 81 », the entry too long for more)", () => {
    // Failure value: « right ».
    expect(
      alignmentOf(
        [line(84, 539.7, "7.2 Appendix B: Summary of the Principles Governing the Use of Force by Police .. 81")],
        AREA,
        NONE,
      ),
    ).toBeUndefined();
  });

  it("a right-set line without leader dots stays right, however wide (10-lpc, the running header)", () => {
    // 10-lpc, body area 49.6 → 523.6: « ITT Reference Number: LPC 2026/03 2 » runs 215.5 → 523.3, wider (307.8) than
    // its left gap (165.9). Failure value: undefined (the condition of 15/12 morning: gap left wider than the line).
    expect(
      alignmentOf([line(215.5, 523.3, "ITT Reference Number: LPC 2026/03 2")], { left: 49.6, right: 523.6 }, NONE),
    ).toBe("right");
  });

  it("refuses only « right »", () => {
    // Failure value: the family named, if it refused every alignment.
    expect(
      refusingFamilyOf("center", {
        lines: [line(10, 90, ENTRY)],
        container: { left: 0, right: 100 },
        uncentredLefts: NONE,
      }),
    ).toBeUndefined();
  });
});

describe("family « contents entry without leader »: an entry on the edge of its neighbours is not set right", () => {
  // 14-policing p5, body area 72 → 540.2: « 6.2 Annexe B : … par la police 111 » runs 83.8 → 539.4, no dot left; the
  // entries 6.1, 6.3 and 6.4 start at 83.8 too.
  const AREA = { left: 72, right: 540.2 };
  const ENTRY = line(
    83.8,
    539.4,
    "6.2 Annexe B : Résumé des Principes régissant le recours à la force par la police 111",
  );

  it("one line ending in a page number, its left edge another uncentred line's, is no right candidate", () => {
    // Failure value: « right » (gap right 0.8 < gap left 11.8).
    expect(alignmentOf([ENTRY], AREA, [72, 83.8, 83.8, 83.8, 83.8])).toBeUndefined();
  });

  it("alone on its left edge (its own edge only), it stays right", () => {
    // Failure value: undefined, the line's own edge counted as a neighbour.
    expect(alignmentOf([ENTRY], AREA, [72, 83.8])).toBe("right");
  });

  it("a line not ending in a page number stays right, even on a shared edge", () => {
    // Failure value: undefined.
    expect(alignmentOf([line(83.8, 539.4, "Our Reference: LPC 2026/03 Date: July")], AREA, [83.8, 83.8])).toBe("right");
  });
});

describe("family « lines sharing an edge »: a block of two lines or more is centred, or set right, on itself", () => {
  // 55-PA p3, container 30.8 → 580.9: « the unauthorized use … » 72 → 530.7, then « institution. It also … » 72 → 526.6.
  const AREA = { left: 30.8, right: 580.9 };

  it("two lines sharing a left edge are not centred, even when each is centred in its container", () => {
    // Centre difference 2.05 > left difference 0. Failure value: « center » (each centre offset < both gaps).
    expect(alignmentOf([line(72, 530.7), line(72, 526.6)], AREA, NONE)).toBeUndefined();
    expect(
      refusingFamilyOf("center", { lines: [line(72, 530.7), line(72, 526.6)], container: AREA, uncentredLefts: NONE })
        ?.name,
    ).toBe("lines sharing an edge");
  });

  it("two lines centred on each other stay centred (05-libya p1, « Faculty … University, » / « Turkey »)", () => {
    // Centre difference 0.05 < left 149.2 and right 149.1. Failure value: undefined.
    expect(alignmentOf([line(61.7, 391.9), line(210.9, 242.8)], { left: 56.7, right: 397.0 }, NONE)).toBe("center");
  });

  it("two lines whose right edges agree worse than their centres are not set right", () => {
    // Container 0 → 100, lines 70 → 98 and 72 → 100: right difference 2 = left difference 2 = centre difference 2:
    // not strictly better. Failure value: « right ».
    expect(alignmentOf([line(70, 98), line(72, 100)], { left: 0, right: 100 }, NONE)).toBeUndefined();
  });

  it("two lines sharing a right edge stay set right", () => {
    // Right difference 0 < left 10 and centre 5. Failure value: undefined.
    expect(alignmentOf([line(70, 100), line(60, 100)], { left: 0, right: 100 }, NONE)).toBe("right");
  });

  it("a single line is none of its business", () => {
    // Failure value: the family named for a block of one line.
    expect(
      refusingFamilyOf("center", { lines: [line(72, 530.7)], container: AREA, uncentredLefts: NONE }),
    ).toBeUndefined();
  });
});

describe("family « single line at the text edge »: one line on the left edge of an uncentred line is not centred", () => {
  // 55-PA p3, container 30.8 → 580.9: « The Privacy Act (PA) protects … » runs 72 → 537.9; the prose the general rule
  // leaves left starts at 72 (« collects, stores, … » 72 → 411.4).
  const AREA = { left: 30.8, right: 580.9 };

  it("a single centred line whose left edge an uncentred line shares is not centred", () => {
    // Failure value: « center » (centre offset 1.0 < gaps 41.2 and 43.0).
    expect(alignmentOf([line(72, 537.9)], AREA, [72, 189])).toBeUndefined();
    expect(refusingFamilyOf("center", { lines: [line(72, 537.9)], container: AREA, uncentredLefts: [72] })?.name).toBe(
      "single line at the text edge",
    );
  });

  it("within SAME_LINE_PT, strictly: 0.9 apart shares the edge, 1 apart does not", () => {
    // 05-libya p1: the title starts at 57.7, « ABSTRACT » at 56.8 (0.9 apart). Failure value: « center ».
    expect(alignmentOf([line(72, 537.9)], AREA, [72.9])).toBeUndefined();
    // Failure value: undefined with a non-strict comparison.
    expect(alignmentOf([line(72, 537.9)], AREA, [73])).toBe("center");
  });

  it("the edges are searched by halves: the boundary holds on both sides, among many edges", () => {
    // Sorted edges around 72: 71 and 73 are exactly SAME_LINE_PT away (not shared), 71.1 and 72.9 are within it.
    const far = [10, 20, 30, 71, 73, 100, 200, 300];
    // Failure value: undefined, if an edge exactly 1 apart were taken.
    expect(alignmentOf([line(72, 537.9)], AREA, far)).toBe("center");
    // Failure values: « center », if the search missed the edge below, then the edge above.
    expect(alignmentOf([line(72, 537.9)], AREA, [10, 20, 71.1, 73, 100])).toBeUndefined();
    expect(alignmentOf([line(72, 537.9)], AREA, [10, 20, 71, 72.9, 100])).toBeUndefined();
  });

  it("a single centred line no uncentred line shares an edge with stays centred (55-PA p3, the running header)", () => {
    // « 2021-2022 Annual Report to Parliament on the Privacy Act » 189 → 420.5. Failure value: undefined.
    expect(alignmentOf([line(189, 420.5)], AREA, [72, 73])).toBe("center");
  });

  it("a block of two lines is none of its business", () => {
    // Failure value: the family named for two lines.
    expect(
      refusingFamilyOf("center", {
        lines: [line(61.7, 391.9), line(210.9, 242.8)],
        container: { left: 56.7, right: 397.0 },
        uncentredLefts: [61.7],
      }),
    ).toBeUndefined();
  });
});

describe("family « rotated text »: a block with a turned line is neither centred nor set right", () => {
  // 47-GrandSoissons p30, a page with /Rotate 90 read unrotated: its words are turned runs, glued across the columns.
  const AREA = { left: 0, right: 100 };
  const turned = (left: number, right: number): AlignedLine => ({ left, right, text: "1/4", isRotated: true });

  it("a turned line set against the right edge is not set right", () => {
    // Failure value: « right ».
    expect(alignmentOf([turned(70, 100)], AREA, NONE)).toBeUndefined();
  });

  it("two turned lines centred on the container and on each other are not centred", () => {
    // 30 → 70 then 45 → 55: centres both 50, centre difference 0 < left 15 and right 15, so the family « lines sharing
    // an edge » lets them through. Failure value: « center ».
    expect(alignmentOf([turned(30, 70), turned(45, 55)], AREA, NONE)).toBeUndefined();
    expect(refusingFamilyOf("center", { lines: [turned(40, 60)], container: AREA, uncentredLefts: NONE })?.name).toBe(
      "rotated text",
    );
  });

  it("a horizontal block is none of its business", () => {
    // Failure value: undefined.
    expect(alignmentOf([line(40, 60)], AREA, NONE)).toBe("center");
  });
});
