/**
 * The first-word width reader is asked once per line of a page; each call filtered then sorted EVERY glyph of the page
 * (global review of 11/12/2026: a 520-row table page of 88 400 glyphs spent 5.8 s there). It now answers from a window
 * of the page's glyphs sorted once by ordinate. The old reader is kept here ONLY as the oracle.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { GlyphFragment } from "../extractor/glyph-positions";
import { measureFirstWordWidth } from "../layout/first-word-width";
import { createFirstWordWidthReader } from "./pdf-line-breaks";
import { SAME_LINE_PT } from "./rules";

const glyph = (text: string, x: number, y: number, width: number): GlyphFragment => ({
  text,
  x,
  y,
  width,
  height: 10,
  matrix: { a: 1, b: 0, c: 0, d: 1, e: x, f: y },
  runId: 0,
  isSpace: text === " ",
  paintCount: 1,
  isStroked: false,
});

/** The reader before 11/12/2026, word for word. */
const oracle =
  (glyphs: readonly GlyphFragment[]) =>
  (y: number, left?: number): number => {
    const sameLine = glyphs
      .filter(
        (found) => Math.abs(found.y - y) <= SAME_LINE_PT && (left === undefined || found.x >= left - SAME_LINE_PT),
      )
      .sort((a, b) => a.x - b.x);
    return measureFirstWordWidth(sameLine.map((found) => (found.isSpace ? { text: " ", width: found.width } : found)));
  };

describe("createFirstWordWidthReader at scale", () => {
  it("🔴 answers as the old reader on any page, ties of position included", () => {
    const glyphArb = fc
      .record({
        text: fc.constantFrom("a", "b", " ", "W"),
        x: fc.integer({ min: 0, max: 40 }),
        y: fc.oneof(fc.integer({ min: 0, max: 20 }), fc.double({ min: 0, max: 20, noNaN: true })),
        width: fc.integer({ min: 1, max: 6 }),
      })
      .map(({ text, x, y, width }) => glyph(text, x, y, width));
    fc.assert(
      fc.property(
        fc.array(glyphArb, { maxLength: 60 }),
        fc.double({ min: -2, max: 22, noNaN: true }),
        fc.option(fc.integer({ min: 0, max: 40 }), { nil: undefined }),
        (glyphs, y, left) => {
          expect(createFirstWordWidthReader(glyphs)(y, left)).toBe(oracle(glyphs)(y, left));
        },
      ),
      { numRuns: 400 },
    );
  });

  it("🔴 a page of 520 rows of 170 glyphs is read line by line in well under a second", () => {
    const glyphs: GlyphFragment[] = [];
    for (let row = 0; row < 520; row++)
      for (let column = 0; column < 170; column++)
        glyphs.push(glyph(column % 9 === 8 ? " " : "a", column * 4, row * 12, 4));
    const read = createFirstWordWidthReader(glyphs);
    const start = performance.now();
    for (let row = 0; row < 520; row++) read(row * 12, 0);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
