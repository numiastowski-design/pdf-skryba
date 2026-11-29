/**
 * The names of the first-party entry (`pdf-skryba/first-party`) renamed to the standard vocabulary in 0.11.0. The
 * behaviour of each name is held by the test of its own module.
 */
import { describe, expect, expectTypeOf, it } from "vitest";

import {
  isGluedRepairNoWorse,
  PUBLISHED_LINK_SCHEME_PATTERN,
  splitIntoChunks,
  type ReferenceTextRun,
} from "./pdf-first-party";
import { isGluedRepairNoWorse as lightIsGluedRepairNoWorse } from "./pdf-light";

describe("first-party names — standard names", () => {
  it("`splitIntoChunks` splits in order", () => {
    expect(splitIntoChunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("`PUBLISHED_LINK_SCHEME_PATTERN` keeps http, https and mailto only", () => {
    expect(PUBLISHED_LINK_SCHEME_PATTERN.test("https://example.org")).toBe(true);
    expect(PUBLISHED_LINK_SCHEME_PATTERN.test("mailto:a@example.org")).toBe(true);
    expect(PUBLISHED_LINK_SCHEME_PATTERN.test("javascript:alert(1)")).toBe(false);
  });

  it("`isGluedRepairNoWorse` here is the glued-word check, as on the light door", () => {
    expect(isGluedRepairNoWorse).toBe(lightIsGluedRepairNoWorse);
  });

  it("`ReferenceTextRun` is published with its text", () => {
    expectTypeOf<ReferenceTextRun["text"]>().toEqualTypeOf<string>();
  });
});
