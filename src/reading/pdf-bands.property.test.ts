/**
 * A column's text edge (`mostFrequentStart`) against the scan it replaced, kept here ONLY as the oracle: each start
 * joins the FIRST known start within `SAME_LINE_PT`, in the order the starts were met. Plus the cost the replacement
 * exists for: a zone whose lines all start at a different place.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { growthOverFourfoldSize, MAX_LINEAR_GROWTH_OVER_FOURFOLD } from "../growth.test.support";
import { findMode } from "../util";
import { SAME_LINE_PT } from "./rules";
import { bandedSplit, mostFrequentStart } from "./pdf-bands";
import type { PositionedItem } from "../model";

/** The scan as it stood before the buckets (cost squared in the distinct starts). */
const oracle = (starts: readonly number[]): number | undefined => {
  const counts = new Map<number, number>();
  for (const x of starts) {
    const key = [...counts.keys()].find((known) => Math.abs(known - x) <= SAME_LINE_PT) ?? x;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const edge = findMode(counts, "smallest");
  return edge !== undefined && counts.get(edge)! >= 2 ? edge : undefined;
};

// Tenths of a point make starts exactly one point apart common (the tolerance's boundary), and a start between two
// known ones (two candidates: the first met must win); a few non-finite values and huge ones test the hostile edge.
const start = fc.oneof(
  { weight: 10, arbitrary: fc.integer({ min: 0, max: 60 }).map((value) => value / 10) },
  { weight: 2, arbitrary: fc.double({ min: -1e6, max: 1e6, noNaN: true }) },
  {
    weight: 1,
    arbitrary: fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0, 1e300, -1e300),
  },
);

describe("mostFrequentStart — the buckets give the scan's edge", () => {
  it("is identical to the scan on random starts", () => {
    fc.assert(
      fc.property(fc.array(start, { maxLength: 40 }), (starts) => {
        expect(mostFrequentStart(starts)).toEqual(oracle(starts));
      }),
      { numRuns: 5_000 },
    );
  });

  it("the first known start wins over a nearer one met later", () => {
    // 10.9 lies within a point of both 10 (met first) and 11.5 (nearer): the scan gives it to the first met. Given to
    // the nearer one, the edges below would swap.
    expect(oracle([10, 11.5, 10.9, 10.9])).toBe(10);
    expect(mostFrequentStart([10, 11.5, 10.9, 10.9])).toBe(10);
    expect(oracle([11.5, 10, 10.9, 10.9])).toBe(11.5);
    expect(mostFrequentStart([11.5, 10, 10.9, 10.9])).toBe(11.5);
  });
});

describe("bandedSplit — a zone whose every line starts elsewhere", () => {
  it("🔴 two-column lines that all start at a different place are split in time linear in the lines", () => {
    // Measured as growth from 5 000 to 20 000 lines, not as a time against a number: the 1 s limit it replaces failed
    // whenever the machine was busy (14/12/2026). Failure value: the scan above (`oracle`), quadratic when every
    // start is new.
    const item = (text: string, x: number, y: number): PositionedItem => ({ text, x, y, width: 1, fontSize: 10 });
    const zone = (n: number): PositionedItem[] =>
      Array.from({ length: n }, (_, i) => [item(`l${String(i)}`, 2 * i, n - i), item("r", 1e6, n - i)]).flat();
    expect(bandedSplit(zone(20_000), 5e5)?.left).toHaveLength(20_000);
    const growth = growthOverFourfoldSize(5_000, zone, (items) => bandedSplit(items, 5e5));
    expect(growth).toBeLessThan(MAX_LINEAR_GROWTH_OVER_FOURFOLD);
  });
});
