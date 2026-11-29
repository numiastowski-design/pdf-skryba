/**
 * The names of the first-party entry (`pdf-skryba/first-party`) renamed to the standard vocabulary in 0.11.0, and the
 * deprecated names kept as aliases until 1.0. The behaviour of each name is held by the test of its own module.
 */
import { describe, expect, expectTypeOf, it } from "vitest";

import {
  chunk,
  isGluedRepairNoWorse,
  noWorse,
  PUBLISHED_LINK_SCHEME_PATTERN,
  PUBLISHED_SCHEME,
  splitIntoChunks,
  type ReferenceCycle,
  type ReferenceTextRun,
} from "./pdf-first-party";

describe("first-party names — standard names, deprecated aliases until 1.0", () => {
  it("`splitIntoChunks` splits in order, and `chunk` is the same function", () => {
    expect(splitIntoChunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk).toBe(splitIntoChunks);
  });

  it("`PUBLISHED_LINK_SCHEME_PATTERN` keeps http, https and mailto only, and `PUBLISHED_SCHEME` is the same pattern", () => {
    expect(PUBLISHED_LINK_SCHEME_PATTERN.test("https://example.org")).toBe(true);
    expect(PUBLISHED_LINK_SCHEME_PATTERN.test("mailto:a@example.org")).toBe(true);
    expect(PUBLISHED_LINK_SCHEME_PATTERN.test("javascript:alert(1)")).toBe(false);
    expect(PUBLISHED_SCHEME).toBe(PUBLISHED_LINK_SCHEME_PATTERN);
  });

  it("`noWorse` here is the glued-word check, as on the light door", () => {
    expect(noWorse).toBe(isGluedRepairNoWorse);
  });

  it("`ReferenceCycle` is the same type as `ReferenceTextRun`", () => {
    expectTypeOf<ReferenceCycle>().toEqualTypeOf<ReferenceTextRun>();
  });
});
