/** The prose-column reading the columns hand the table detector (`./column-discriminant.ts#readProseColumns`, 11/12/2026:
 *  a reading, not the three rules). */
import { describe, expect, it } from "vitest";

import {
  detectColumnGutter,
  hasRepeatedSecondRhythm,
  looksLikeTextColumns,
  cutAlongInkedEdges,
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

describe("cutAlongInkedEdges — the column cut over a band, among painted cell edges (11/12/2026: the columns' choice)", () => {
  const line = (...xs: [number, number][]): Fragment[] => xs.map(([x, width]) => frag("text", x, 700, width));

  it("takes the edge most lines straddle, and refuses one a fragment crosses", () => {
    const band = [line([50, 100], [300, 100]), line([50, 100], [300, 100]), line([50, 300])];
    // 200 is crossed by the third line's fragment (50..350): refused. Failure value: 200 kept.
    expect(cutAlongInkedEdges(band, [200])).toBeUndefined();
    expect(cutAlongInkedEdges([band[0]!, band[1]!], [200, 250])).toBe(200);
  });

  it("needs one line with text on both sides: a band on one side has nothing to untangle", () => {
    expect(cutAlongInkedEdges([line([50, 100]), line([50, 100])], [200])).toBeUndefined();
    // Blank fragments are not ink: they neither cross nor straddle.
    expect(cutAlongInkedEdges([[frag("   ", 150, 700, 100), ...line([50, 50], [300, 50])]], [200])).toBe(200);
  });
});
