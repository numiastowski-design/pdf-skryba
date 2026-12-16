/** A word painted twice over itself, at two sizes, is one word (`./glyph-doubled-words.ts`). */
import { describe, expect, it } from "vitest";

import { dropDoubledWords } from "./glyph-doubled-words";
import type { GlyphFragment } from "./glyph-positions";

/** A word as one text-showing operator `runId`: its glyphs `0.55 em` apart. */
const word = (text: string, x: number, y: number, size: number, runId: number): GlyphFragment[] =>
  [...text].map((character, k) => ({
    text: character,
    x: x + 0.55 * size * k,
    y,
    width: 0.55 * size,
    height: size,
    matrix: { a: size, b: 0, c: 0, d: size, e: x + 0.55 * size * k, f: y },
    runId,
    isSpace: character === " ",
    paintCount: 1,
    isStroked: false,
  }));
const text = (glyphs: readonly GlyphFragment[]): string => glyphs.map((glyph) => glyph.text).join("");

describe("dropDoubledWords", () => {
  it("06-homes p2: « OFFICIAL » white at 12 pt, then black at 9.96 pt 2.88 pt lower, both centred: kept once", () => {
    // The page's two paintings (runs at x 275.81 / 276.65, widths 43.33 / 40.92, baselines 21.48 / 18.60).
    const white = word("OFFICIAL", 275.81, 21.48, 12, 52);
    const black = word("OFFICIAL", 276.65, 18.6, 9.96, 120);
    // FAILS WITH (16/12/2026): expected 'OFFICIALOFFICIAL' to be 'OFFICIAL'
    expect(text(dropDoubledWords([...white, ...black]))).toBe("OFFICIAL");
  });

  it("the same word on the next line (0.8 em lower, the tightest legible leading) is kept", () => {
    const glyphs = [...word("Yes", 100, 100, 10, 1), ...word("Yes", 100, 92, 10, 2)];
    expect(text(dropDoubledWords(glyphs))).toBe("YesYes");
  });

  it("the same word beside itself on its line, less than half over it, is kept", () => {
    // « Yes » is 16.5 pt wide: the second starts 9 pt on, 7.5 pt over it (0.45 of it).
    expect(text(dropDoubledWords([...word("Yes", 100, 100, 10, 1), ...word("Yes", 109, 100, 10, 2)]))).toBe("YesYes");
  });

  it("another word over a word, a single character, or blanks are never compared", () => {
    expect(text(dropDoubledWords([...word("OFFICIAL", 100, 100, 10, 1), ...word("OFFICIAl", 100, 99, 10, 2)]))).toBe(
      "OFFICIALOFFICIAl",
    );
    expect(text(dropDoubledWords([...word("A", 100, 100, 10, 1), ...word("A", 100, 99, 12, 2)]))).toBe("AA");
    expect(text(dropDoubledWords([...word("  ", 100, 100, 10, 1), ...word("  ", 100, 99, 12, 2)]))).toBe("    ");
  });

  it("the same array comes back when nothing is doubled", () => {
    const glyphs = word("ab", 10, 100, 10, 1);
    expect(dropDoubledWords(glyphs)).toBe(glyphs);
  });
});
