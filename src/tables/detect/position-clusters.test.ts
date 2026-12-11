/** The clustering of positions, moved from `layout/geometry.test.ts` on 11/12/2026 beside its function: the tables'
 *  entry no longer hands it out (it carries a rule as its default tolerance). */
import { describe, expect, it } from "vitest";

import { clusterPositions } from "./position-clusters";

describe("clusterPositions", () => {
  it("returns an empty array for no input", () => {
    expect(clusterPositions([])).toEqual([]);
  });

  it("keeps far-apart values distinct", () => {
    expect(clusterPositions([10, 100, 500])).toEqual([10, 100, 500]);
  });

  it("merges near-duplicates into their average", () => {
    expect(clusterPositions([100, 101, 99.5])).toEqual([100.16666666666667]);
  });

  it("respects a custom tolerance", () => {
    expect(clusterPositions([100, 110], 5)).toEqual([100, 110]);
    expect(clusterPositions([100, 110], 15)).toEqual([105]);
  });
});
