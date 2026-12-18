/**
 * Exhaustive audit of 07/10/2026 (P2-F6): positions are grouped by CHAINING (each ≤ 2 pt from the previous), then each group's
 * members were re-found by a WINDOW of ±2 pt around the group's mean. A border painted in pieces at x = 100, 102, 104, 106 is one
 * group of mean 103, but the window kept only 102 and 104: pieces 100 and 106 left the border's extent. The members are the group's.
 */
import { describe, expect, it } from "vitest";
import { mergeCollinear, type MergedLine } from "./vector-grid";

const piece = (at: number, lo: number, hi: number): MergedLine => ({ at, low: lo, high: hi, thickness: 1 });

describe("mergeCollinear — every piece of a chained group counts", () => {
  it("🔴 pieces at 100, 102, 104, 106: one line spanning all their lengths", () => {
    const merged = mergeCollinear([piece(100, 0, 10), piece(102, 10, 20), piece(104, 20, 30), piece(106, 30, 40)]);
    expect(merged).toHaveLength(1);
    expect([merged[0]!.low, merged[0]!.high]).toEqual([0, 40]);
  });
});

describe("mergeCollinear — a run stands where it is painted (55-PA p27, 18/12/2026)", () => {
  it("🔴 the separators of three stacked tables do not lend each other their position", () => {
    // FAILS WITH (18/12/2026): expected [ 216.6, 216.6, 216.6 ] to deeply equal [ 214.1, 216.6, 219.1 ]
    const at = [0, 1, 2].flatMap((table) => {
      const x = 214.1 + table * 2 + table * 0.5;
      return [piece(x - 0.25, table * 100, table * 100 + 60), piece(x + 0.25, table * 100, table * 100 + 60)];
    });
    expect(mergeCollinear(at, true).map((line) => Number(line.at.toFixed(1)))).toEqual([214.1, 216.6, 219.1]);
  });

  it("within reach of its strokes, the group's centre stays (one border painted 1 pt apart from row to row)", () => {
    const merged = mergeCollinear([piece(100, 0, 40), piece(101, 60, 100)], true);
    expect(merged.map((line) => line.at)).toEqual([100.5, 100.5]);
  });
});
