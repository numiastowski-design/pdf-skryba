/** A word read from its letter shapes: on letters of a made-up font, drawn turned and enlarged. */
import { describe, expect, it } from "vitest";

import { createOutlineBudget, outlineFontOf, readOutlinedWord, type Shape } from "./outlined-word";

type Contour = { x: number; y: number }[];
const contour = (...points: [number, number][]): Contour => points.map(([x, y]) => ({ x, y }));
const bar = (left: number, width: number, height = 1466): Contour =>
  contour([left, 0], [left, height], [left + width, height], [left + width, 0]);

/** Glyphs in a 2048 em: an I and an l, both plain bars, 0.075 apart in width as Arial's. */
const GLYPHS: Record<string, { contours: Contour[]; advance: number }> = {
  I: { contours: [bar(191, 194)], advance: 569 },
  l: { contours: [bar(131, 180)], advance: 455 },
  L: {
    contours: [contour([150, 0], [150, 1466], [344, 1466], [344, 173], [1066, 173], [1066, 0])],
    advance: 1139,
  },
  T: {
    contours: [
      contour([531, 0], [531, 1293], [48, 1293], [48, 1466], [1210, 1466], [1210, 1293], [725, 1293], [725, 0]),
    ],
    advance: 1251,
  },
  F: {
    contours: [
      contour(
        ...([
          [168, 0],
          [168, 1466],
          [1157, 1466],
          [1157, 1293],
          [362, 1293],
          [362, 839],
          [1050, 839],
          [1050, 666],
          [362, 666],
          [362, 0],
        ] as [number, number][]),
      ),
    ],
    advance: 1251,
  },
};
/** « Τ », the Greek capital tau: the very outline of « T ». */
const CODES: Record<string, string> = { ...Object.fromEntries(Object.keys(GLYPHS).map((key) => [key, key])), Τ: "T" };
const fontOf = (codes: Record<string, string> = CODES) => {
  const names = Object.keys(GLYPHS);
  const cmap = (code: number): number | undefined => {
    const name = codes[String.fromCodePoint(code)];
    return name === undefined ? undefined : names.indexOf(name) + 1;
  };
  const outlines = { unitsPerEm: 2048, outlineOf: (glyph: number) => GLYPHS[names[glyph - 1]!] };
  return outlineFontOf(outlines, cmap, createOutlineBudget())!;
};

/** The word drawn at 45 degrees, 0.05 pt per font unit, from (100, 100). */
const drawn = (
  word: string,
  tweak: (point: { x: number; y: number }) => { x: number; y: number } = (p) => p,
): Shape[] => {
  const shapes: Shape[] = [];
  const turn = Math.SQRT1_2 * 0.05;
  let pen = 0;
  for (const character of word) {
    if (character === " ") {
      pen += 569;
      continue;
    }
    const { contours, advance } = GLYPHS[character]!;
    const at = pen;
    shapes.push(
      contours.map((line) =>
        line.map(tweak).map(({ x, y }) => ({ x: 100 + (at + x - y) * turn, y: 100 + (at + x + y) * turn })),
      ),
    );
    pen += advance;
  }
  return shapes;
};
const read = (shapes: readonly Shape[], fonts = [fontOf()]): string | undefined =>
  readOutlinedWord(shapes, fonts, createOutlineBudget());

describe("readOutlinedWord", () => {
  it("🔴 reads the word its shapes spell in the document's font, whatever the order they were drawn in", () => {
    expect(read(drawn("LIFTTIL"))).toBe("LIFTTIL");
    expect(read([...drawn("LIFTTIL")].reverse())).toBe("LIFTTIL");
  });

  it("tells two plain bars apart by the scale the other letters set", () => {
    expect(read(drawn("LlFTIT"))).toBe("LlFTIT");
  });

  it("puts a space where the pen steps further than the letter's advance", () => {
    expect(read(drawn("LIFT TILT"))).toBe("LIFT TILT");
  });

  it("the same word in two fonts of the document is one word", () => {
    expect(read(drawn("LIFTTIL"), [fontOf(), fontOf()])).toBe("LIFTTIL");
  });

  describe("gives no word rather than a guess", () => {
    it("a letter no embedded font draws", () => {
      const { F: _missing, ...codes } = CODES;
      expect(read(drawn("LIFTTIL"), [fontOf(codes)])).toBeUndefined();
      expect(read(drawn("LIFTTIL"), [])).toBeUndefined();
    });
    it("shapes close to the letters, not theirs (another typeface)", () => {
      expect(read(drawn("LIFTTIL", ({ x, y }) => ({ x, y: y > 1000 && y < 1400 ? y - 90 : y })))).toBeUndefined();
    });
    it("two characters of one script with one outline", () => {
      expect(read(drawn("LIFTTIL"), [fontOf({ ...CODES, Ŧ: "T" })])).toBeUndefined();
    });
    it("bars alone: any of them may be an I, an l", () => {
      expect(read(drawn("IIIIII"))).toBeUndefined();
    });
    it("a hostile file: the work is bounded for the document", () => {
      expect(readOutlinedWord(drawn("LIFTTIL"), [fontOf()], { left: 100, points: 100 })).toBeUndefined();
    });
    it("a hostile font: one glyph named by every code is read once, and a font past the points is not read", () => {
      let reads = 0;
      const outlines = { unitsPerEm: 2048, outlineOf: () => ((reads += 1), GLYPHS["L"]) };
      expect(outlineFontOf(outlines, () => 1, createOutlineBudget())!.scripts[0]!.length).toBeGreaterThan(400);
      expect(reads).toBe(1);
      expect(outlineFontOf(outlines, (code) => code, { left: 100, points: 100 })).toBeUndefined();
    });
  });
});
