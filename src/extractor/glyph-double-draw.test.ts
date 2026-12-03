/** Poppler's duplicate suppression on glyphs built by hand (corpus 132 p2, 19/10/2026). */
import { describe, expect, it } from "vitest";
import { dropDoubleDraws } from "./glyph-double-draw";
import type { GlyphFragment } from "./glyph-positions";

const glyph = (text: string, x: number, y: number, size = 10): GlyphFragment => ({
  text,
  x,
  y,
  width: 5,
  height: size,
  matrix: { a: size, b: 0, c: 0, d: size, e: x, f: y },
  runId: 1,
  isSpace: false,
  paintCount: 1,
  isStroked: false,
});
const word = (s: string, x: number, y: number, size = 10): GlyphFragment[] =>
  [...s].map((ch, k) => glyph(ch, x + 6 * k, y, size));
const text = (gs: readonly GlyphFragment[]): string => gs.map((g) => g.text).join("");

describe("dropDoubleDraws", () => {
  it("a word drawn again 0.05 em across and 0.01 em along is kept once", () => {
    expect(text(dropDoubleDraws([...word("Street", 10, 100), ...word("Street", 10.1, 100.5)]))).toBe("Street");
  });

  it("🔴 the second drawing 0.23 to 0.5 em across is the same defect: kept once (corpus 132 p2, 23/10/2026)", () => {
    // The pair at y 457.27 / 459.55 (9.96 pt) was kept on 19/10 as « two boxes »; the .docx truth holds each label once, xpdf prints
    // « SSuuiittee » (the two overlap). FAILS WITH: "ClickClick".
    expect(text(dropDoubleDraws([...word("Click", 203, 457.27, 9.96), ...word("Click", 203, 459.55, 9.96)]))).toBe(
      "Click",
    );
    // 0.45 em: past the ±0.3 em the lookup used to scan, still a double (Fable's review).
    expect(text(dropDoubleDraws([...word("City", 10, 100), ...word("City", 10, 104.5)]))).toBe("City");
  });

  it("counter-proofs: 0.8 em across (the tightest legible leading), 0.12 em along, another size, another character are all kept", () => {
    const apart = [...word("Click", 10, 100), ...word("Click", 10, 108)];
    expect(text(dropDoubleDraws(apart))).toBe("ClickClick");
    const along = [glyph("a", 10, 100), glyph("a", 11.2, 100)];
    expect(dropDoubleDraws(along)).toHaveLength(2);
    const size = [glyph("a", 10, 100, 10), glyph("a", 10, 100.2, 12)];
    expect(dropDoubleDraws(size)).toHaveLength(2);
    const other = [glyph("a", 10, 100), glyph("o", 10.1, 100.2)];
    expect(dropDoubleDraws(other)).toHaveLength(2);
  });

  it("🔴 two sizes « the same » within 0.1 % but filed apart (9.994 / 10 pt) are still one glyph drawn twice (Fable, 23/10/2026)", () => {
    // The grid filed glyphs by size rounded to 0.01 pt while « same size » tolerates 0.1 %: 9.994 and 10 met the rule but were never compared.
    // FAILS WITH: "StreetStreet".
    expect(text(dropDoubleDraws([...word("Street", 10, 100, 10), ...word("Street", 10.1, 100.5, 9.994)]))).toBe(
      "Street",
    );
    // At a large ordinate too, where a grid scaled by each glyph's own size puts the two copies in cells several indices apart.
    expect(text(dropDoubleDraws([...word("Street", 500, 790, 10), ...word("Street", 500.1, 790.5, 9.994)]))).toBe(
      "Street",
    );
  });

  it("the same array comes back when nothing is doubled", () => {
    const g = word("ab", 10, 100);
    expect(dropDoubleDraws(g)).toBe(g);
  });
  it("🔴 a glyph of an absurd size (1e16 pt) ends: never compared (Fable's review of b8aa99d5, 23/10/2026)", () => {
    // `bucket++` no longer changes a bucket ≥ 2^53: the lookup never returned. FAILS WITH: the test timing out.
    const huge = [glyph("a", 10, 100, 1e16), glyph("a", 10, 100.5, 1e16)];
    expect(dropDoubleDraws(huge)).toHaveLength(2);
  }, 2_000);

  it("🔴 thousands of tiny glyphs of distinct sizes in one cell stay linear (Fable's review of b8aa99d5, 23/10/2026)", () => {
    // 150 positions on a 0.01 pt grid inside one cell, sizes 0.001 + k·4e-6 pt (never within the 1e-3 size rule): one cell's list grew
    // without bound, 40 000 glyphs took 2.8 s and doubled ×4.5 per doubling. FAILS WITH: the test timing out.
    const tiny: GlyphFragment[] = [];
    for (let i = 0; i < 80_000; i++) {
      const p = i % 150;
      tiny.push(glyph("a", 100 + (p % 5) * 0.01, 300 + Math.floor(p / 5) * 0.01, 0.001 + Math.floor(i / 150) * 4e-6));
    }
    expect(dropDoubleDraws(tiny)).toHaveLength(80_000);
  }, 10_000);
});

/** What the lookup gives today, pinned before its filing changed from string keys to numbers (03/12/2026): every
 *  expected value below was read on the string-keyed code. */
describe("dropDoubleDraws, pinned output", () => {
  it("two sizes « the same » on each side of a bucket edge (10.249 / 10.251 pt) are one glyph, in both orders", () => {
    // 10.249 pt is filed in bucket 20 and 10.251 pt in bucket 21: only the neighbour bucket's cells hold the first drawing.
    expect(text(dropDoubleDraws([...word("Edge", 10, 100, 10.249), ...word("Edge", 10.1, 100.5, 10.251)]))).toBe(
      "Edge",
    );
    expect(text(dropDoubleDraws([...word("Edge", 10, 100, 10.251), ...word("Edge", 10.1, 100.5, 10.249)]))).toBe(
      "Edge",
    );
    // Near 1 pt, where the smaller neighbour is the 0.5 pt bucket and its span is three cells.
    expect(dropDoubleDraws([glyph("a", 10, 100, 0.7499), glyph("a", 10.05, 100.3, 0.7501)])).toHaveLength(1);
    expect(dropDoubleDraws([glyph("a", 10, 100, 0.7501), glyph("a", 10.05, 100.3, 0.7499)])).toHaveLength(1);
    // The edge of the window itself: 0.1 em along is no longer a second drawing, just under is.
    expect(dropDoubleDraws([glyph("a", 10, 100, 10), glyph("a", 11, 100, 10)])).toHaveLength(2);
    expect(dropDoubleDraws([glyph("a", 10, 100, 10), glyph("a", 10.999, 105.999, 10)])).toHaveLength(1);
    expect(dropDoubleDraws([glyph("a", 10, 100, 10), glyph("a", 10, 106, 10)])).toHaveLength(2);
  });

  it("a cell files 32 glyphs: the 33rd stays on the page but a later copy of it is not seen", () => {
    // 33 sizes of one bucket, 0.125 % apart (never « the same size »), at one point.
    const sizeAt = (k: number): number => 9.76 + 0.0125 * k;
    const stack = Array.from({ length: 33 }, (_, k) => glyph("a", 100.5, 300.5, sizeAt(k)));
    expect(dropDoubleDraws(stack)).toBe(stack);
    // FAILS WITH (no cap): 33.
    expect(dropDoubleDraws([...stack, glyph("a", 100.5, 300.5, sizeAt(31))])).toHaveLength(33);
    expect(dropDoubleDraws([...stack, glyph("a", 100.5, 300.5, sizeAt(32))])).toHaveLength(34);
  });

  it("the largest size compared is 14 400 pt; past it a glyph is kept and never compared", () => {
    expect(dropDoubleDraws([glyph("a", 10, 100, 14_400), glyph("a", 10, 100.5, 14_400)])).toHaveLength(1);
    expect(dropDoubleDraws([glyph("a", 10, 100, 14_400.5), glyph("a", 10, 100.5, 14_400.5)])).toHaveLength(2);
  });

  it("hostile coordinates: a far, negative or non-finite origin is filed and compared as any other", () => {
    for (const far of [1e300, -1e300, 2 ** 53, 16_777_216.5, -16_777_217.5, 4e8]) {
      expect(dropDoubleDraws([glyph("a", far, 100), glyph("a", far, 100.5)])).toHaveLength(1);
      expect(dropDoubleDraws([glyph("a", 10, far), glyph("a", 10.1, far)])).toHaveLength(1);
      expect(dropDoubleDraws([glyph("a", far, far), glyph("a", far, far), glyph("b", far, far)])).toHaveLength(2);
    }
    // Around the origin, the two copies on each side of zero.
    expect(dropDoubleDraws([glyph("a", -0.05, -0.2), glyph("a", 0.02, 0.3), glyph("a", -0, 0)])).toHaveLength(1);
    expect(dropDoubleDraws([glyph("a", -200, -300), glyph("a", -200.1, -300.5), glyph("a", -212, -300)])).toHaveLength(
      2,
    );
    // A non-finite origin is never « less than 0.1 em away »: both stay.
    for (const none of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(dropDoubleDraws([glyph("a", none, 100), glyph("a", none, 100)])).toHaveLength(2);
      expect(dropDoubleDraws([glyph("a", 10, none), glyph("a", 10, none)])).toHaveLength(2);
    }
  });

  // Review of 03/12/2026: two cells merged by a filing key change the output only once the merged cell passes its cap of
  // 32, so each test fills a cell that must stay apart with 32 glyphs, then puts a first drawing and its copy in the cell
  // looked up. Kept apart: the copy is dropped (33 kept). Merged: the first drawing finds the cell full, is not filed, and
  // its copy stays (34).
  describe("cells kept apart by every level of the filing key", () => {
    const fullCellAt = (x: number, y: number, sizeAt: (k: number) => number): GlyphFragment[] =>
      Array.from({ length: 32 }, (_, k) => glyph("a", x, y, sizeAt(k)));
    const sameBucket = (k: number): number => 9.76 + 0.0125 * k;
    const pair = [glyph("a", 10.5, 100.5, 10), glyph("a", 10.5, 100.7, 10)];

    it("a column 2^32 cells away (a key truncated to 32 bits, or a column ignored, would merge them)", () => {
      expect(dropDoubleDraws([...fullCellAt(10.5 + 2 ** 32, 100.5, sameBucket), ...pair])).toHaveLength(33);
    });

    it("a row 1000 rows away (a row key taken modulo 1000 would merge them)", () => {
      expect(dropDoubleDraws([...fullCellAt(10.5, 100.5 + 6000, sameBucket), ...pair])).toHaveLength(33);
    });

    it("the next size bucket at the same point (a bucket key ignored would merge them)", () => {
      // 10.25 to 10.59 pt, 0.1 % apart or more: never « the same size » as each other nor as the pair's 10 pt.
      expect(dropDoubleDraws([...fullCellAt(10.5, 100.5, (k) => 10.25 + 0.011 * k), ...pair])).toHaveLength(33);
    });
  });

  it("two texts never share a filing, whatever characters they hold", () => {
    const mixed = [glyph("a|20", 10, 100), glyph("a", 10, 100.2), glyph("|", 10, 100.4), glyph("a|20", 10.1, 100.6)];
    expect(text(dropDoubleDraws(mixed))).toBe("a|20a|");
  });

  it("40 000 glyphs of a drawn page (9 sizes, 6 characters, copies a hair apart): the same glyphs are kept", () => {
    // A fixed linear congruential sequence: no randomness, the page is the same at every run.
    let state = 20_261_203;
    const next = (): number => {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
      return state / 4_294_967_296;
    };
    const sizes = [0.7, 1.1, 8, 9.994, 10, 10.249, 10.251, 12, 600];
    const characters = ["a", "b", "c", "d", "e", " "];
    const page: GlyphFragment[] = [];
    while (page.length < 40_000) {
      const size = sizes[Math.floor(next() * sizes.length)] ?? 10;
      const character = characters[Math.floor(next() * characters.length)] ?? "a";
      // Origins on a lattice of the size, each drawn one to three times within about the rule's window.
      const x = Math.floor(next() * 40) * size * 0.35 - 20;
      const y = Math.floor(next() * 40) * size * 0.9 - 20;
      const copies = 1 + Math.floor(next() * 3);
      for (let copy = 0; copy < copies; copy++) {
        const drawn = glyph(
          character,
          x + next() * 0.15 * size,
          y + next() * 0.9 * size,
          size * (1 + (next() - 0.5) * 3e-3),
        );
        page.push(copy === 1 && next() < 0.1 ? { ...drawn, matrix: { ...drawn.matrix, b: 0.2 } } : drawn);
      }
    }
    const indexOf = new Map(page.map((drawn, index) => [drawn, index]));
    const kept = dropDoubleDraws(page);
    let checksum = 0;
    for (const drawn of kept) checksum = (Math.imul(checksum, 31) + (indexOf.get(drawn) ?? -1)) >>> 0;
    expect({ drawn: page.length, kept: kept.length, checksum }).toEqual({
      drawn: 40_000,
      kept: 29_607,
      checksum: 585_905_526,
    });
  });
});
