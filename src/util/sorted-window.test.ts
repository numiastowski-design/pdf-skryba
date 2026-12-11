import { describe, expect, it } from "vitest";

import { firstIndexAtLeast, itemsBetween } from "./sorted-window";

describe("sorted windows", () => {
  const values = [1, 3, 3, 5, 8];
  it("finds the first index whose key reaches a value", () => {
    // Failure values: the index of the last 3, or of the value past it.
    expect(firstIndexAtLeast(values, 3, (value) => value)).toBe(1);
    expect(firstIndexAtLeast(values, 0, (value) => value)).toBe(0);
    expect(firstIndexAtLeast(values, 9, (value) => value)).toBe(5);
  });

  it("returns the items whose key lies in a closed range, in order", () => {
    expect(itemsBetween(values, 3, 5, (value) => value)).toEqual([3, 3, 5]);
    expect(itemsBetween(values, 6, 7, (value) => value)).toEqual([]);
  });
});
