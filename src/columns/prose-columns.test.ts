/** The prose-column reading the columns hand the table detector (`./column-discriminant.ts#readProseColumns`, 11/12/2026:
 *  a reading, not the three rules). */
import { describe, expect, it } from "vitest";

import {
  detectColumnGutter,
  hasRepeatedSecondRhythm,
  looksLikeTextColumns,
  once,
  paperAreaOf,
  readProseColumns,
} from "./column-discriminant";
import type { Fragment } from "doc-ir/internal";

const frag = (text: string, x: number, y: number, width: number): Fragment => ({ text, x, y, width, height: 10 });

const twoColumns = (text: string): Fragment[][] =>
  Array.from({ length: 12 }, (_, i) => [frag(text, 50, 700 - i * 14, 200), frag(text, 350, 700 - i * 14, 200)]);

describe("readProseColumns — the three stages, read once", () => {
  it.each([
    ["short labels", twoColumns("left text")],
    ["wrapped prose", twoColumns("the quick brown fox jumps over the lazy dog and runs on")],
    ["one column", Array.from({ length: 12 }, (_, i) => [frag("a line of text", 50, 700 - i * 14, 400)])],
  ])("gives what the three rules give on %s", (_, lines) => {
    const reading = readProseColumns(lines);
    const gutter = detectColumnGutter(lines);
    expect(reading.secondRhythm()).toBe(hasRepeatedSecondRhythm(lines));
    const expected =
      gutter && !hasRepeatedSecondRhythm(lines) && looksLikeTextColumns(lines, gutter.cut) ? gutter.cut : undefined;
    expect(reading.proseCut()).toBe(expected);
  });

  it("measures each stage once, a false or absent answer included (counted, not compared)", () => {
    for (const answer of [false, undefined, 12]) {
      let measured = 0;
      const stage = once(() => (measured++, answer));
      stage();
      stage();
      // Failure value: 2, the stage measured again because its answer is falsy.
      expect(measured).toBe(1);
      expect(stage()).toBe(answer);
    }
  });
});

describe("paperAreaOf — the paper of a page, as the columns judge it (11/12/2026: an area, not their share)", () => {
  it("is the share of the page above which a fill is the paper, whatever the sign of the sides", () => {
    // Failure value: the whole page (480 000), the share forgotten.
    expect(paperAreaOf(600, 800)).toBe(384_000);
    expect(paperAreaOf(600, -800)).toBe(384_000);
  });
});
