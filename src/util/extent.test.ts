import { describe, expect, it } from "vitest";

import { computeMaximum, computeMinimum } from "./extent";

describe("minOf / maxOf", () => {
  it("answer like Math.min / Math.max, empty list included", () => {
    const xs = [3, -1, 7];
    expect(computeMinimum(xs, (x) => x)).toBe(Math.min(...xs));
    expect(computeMaximum(xs, (x) => x * 2)).toBe(14);
    expect(computeMinimum([], (x: number) => x)).toBe(Infinity);
    expect(computeMaximum([], (x: number) => x)).toBe(-Infinity);
  });

  it("take 300 000 items without throwing", () => {
    const big = Array.from({ length: 300_000 }, (_, i) => i);
    expect(computeMinimum(big, (x) => x)).toBe(0);
    expect(computeMaximum(big, (x) => x)).toBe(299_999);
  });
});
