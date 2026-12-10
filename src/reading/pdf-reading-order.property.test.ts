/**
 * The tie-break's connected components (`tieOverlapComponents`) against the pairwise algorithm they replaced, kept here
 * ONLY as the oracle: same components, same order of components, same order of members, on random inputs biased
 * toward the threshold (extents that overlap by exactly 1 pt, equal lefts, shared segments). Plus the cost the
 * replacement exists for: a page whose lines all share one declared rank.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { segmentsInDeclaredOrder, tieOverlapComponents } from "./pdf-reading-order";
import type { PdfTextRun } from "../extractor/pdf-source";

interface Extent {
  readonly segment: number;
  readonly left: number;
  readonly right: number;
}

const THRESHOLD = 1;

/** The pairwise algorithm as it stood before the sweep (cost squared in the extents). */
const oracle = (extents: readonly Extent[]): number[][] => {
  const parent = extents.map((_, index) => index);
  const rootOf = (start: number): number => {
    let node = start;
    while (parent[node] !== node) {
      parent[node] = parent[parent[node]!]!;
      node = parent[node]!;
    }
    return node;
  };
  for (let i = 0; i < extents.length; i++)
    for (let j = i + 1; j < extents.length; j++) {
      const first = extents[i]!;
      const second = extents[j]!;
      const overlap = Math.min(first.right, second.right) - Math.max(first.left, second.left);
      if (first.segment !== second.segment && overlap > THRESHOLD) parent[rootOf(j)] = rootOf(i);
    }
  const byRoot = new Map<number, number[]>();
  extents.forEach((_, index) => {
    const root = rootOf(index);
    byRoot.set(root, [...(byRoot.get(root) ?? []), index]);
  });
  return [...byRoot.values()];
};

// Integers and half-points make exact threshold overlaps and equal lefts common; a few non-finite values test the
// hostile edge (a NaN extent never joins anything in the oracle).
const coordinate = fc.oneof(
  { weight: 8, arbitrary: fc.integer({ min: 0, max: 40 }).map((value) => value / 2) },
  { weight: 2, arbitrary: fc.double({ min: -50, max: 50, noNaN: true }) },
  { weight: 1, arbitrary: fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0) },
);
const extent = fc
  .record({ segment: fc.integer({ min: 0, max: 3 }), left: coordinate, width: coordinate })
  .map(({ segment, left, width }): Extent => ({ segment, left, right: left + width }));

describe("tieOverlapComponents — the sweep gives the pairwise algorithm's components, in its order", () => {
  it("is identical to the pairwise oracle on random extents", () => {
    fc.assert(
      fc.property(fc.array(extent, { maxLength: 40 }), (extents) => {
        expect(tieOverlapComponents(extents, THRESHOLD)).toEqual(oracle(extents));
      }),
      { numRuns: 3_000 },
    );
  });

  it("the generator reaches the interesting cases: multi-member components and threshold-exact overlaps", () => {
    // A fixture is worth what it exercises: without joined components the identity above would hold trivially.
    const samples = fc.sample(fc.array(extent, { maxLength: 40 }), { numRuns: 300, seed: 7 });
    expect(samples.some((extents) => oracle(extents).some((component) => component.length > 2))).toBe(true);
    expect(samples.some((extents) => oracle(extents).length > 1 && oracle(extents).length < extents.length)).toBe(true);
  });
});

describe("segmentsInDeclaredOrder — one declared rank over a whole hostile page", () => {
  it("🔴 20 000 lines under one marked-content id, each its own segment, are tie-broken in well under a second", () => {
    const n = 20_000;
    const line = (i: number): PdfTextRun => ({
      text: String(i),
      x: 0,
      y: i,
      width: 100,
      height: 10,
      fontSize: 10,
      matrix: { a: 10, b: 0, c: 0, d: 10, e: 0, f: 0 },
      fontId: undefined,
      weight: "normal",
      isRotated: false,
      hasEOL: false,
      markedContentId: "one",
      isArtifact: false,
    });
    const segments = Array.from({ length: n }, (_, i) => [[line(i)]]);
    const started = performance.now();
    const out = segmentsInDeclaredOrder(segments, () => 0);
    const elapsed = performance.now() - started;
    expect(out.flat().flat()).toHaveLength(n);
    // The highest line first: every line overlaps every other, so the whole page is one component.
    expect(out.flat().flat()[0]!.text).toBe(String(n - 1));
    expect(elapsed).toBeLessThan(1_000);
  });
});
