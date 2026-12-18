/** A stacked fraction written in its line: what makes one, how it is written, and the neighbours that are none. */
import { describe, expect, it } from "vitest";

import { inlineStackedFractions, linesFromItems } from "./index";

interface Item {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  isItalic?: boolean;
}
const item = (text: string, x: number, y: number, width: number, fontSize = 11): Item => ({
  text,
  x,
  y,
  width,
  fontSize,
});

/** « argument de [c − a over b − a] . », at the places of 51-Programme p8 (the points of the page). */
const before = item("argument de", 329.2, 689.6, 61.7);
const stop = item(".", 423.7, 689.6, 3.1);
const above = [item("a", 413.7, 696.9, 6.3), item("c", 396.6, 696.9, 5.6), item("−", 405.3, 696.9, 6.2)];
const below = [item("a", 413.9, 681.1, 6.3), item("b", 396.6, 681.1, 6.3), item("−", 405.5, 681.1, 6.2)];
const bar = { y: 692.67, left: 395.97, right: 420.93 };
const textLines = (items: readonly Item[], bars = [bar], bands: { top: number; bottom: number }[] = []): string[] =>
  linesFromItems(inlineStackedFractions(items, bars, bands)).map((line) => line.text);

describe("inlineStackedFractions", () => {
  it("🔴 writes the fraction in its line, brackets around each piece of two terms", () => {
    expect(textLines([before, ...below, ...above, stop])).toEqual(["argument de (c − a)/(b − a)."]);
  });

  it("a piece of one term takes no bracket: « 1/2 », « 2π/5 »", () => {
    const host = item("x =", 100, 500, 18);
    const rule = { y: 503.1, left: 122, right: 128 };
    const half = [item("1", 122, 507, 6), item("2", 122, 493, 6)];
    expect(textLines([host, ...half], [rule])).toEqual(["x = 1/2"]);
    const wide = { y: 503.1, left: 122, right: 136 };
    const angle = [item("2", 122, 507, 6), item("π", 128.5, 507, 7.5), item("5", 126, 493, 6)];
    expect(textLines([host, ...angle], [wide])).toEqual(["x = 2π/5"]);
  });

  it("each rewritten item leads back to the one it was read from, its style kept", () => {
    const sources: string[] = [];
    const italic = above.map((piece) => ({ ...piece, isItalic: piece.text !== "−" }));
    const out = inlineStackedFractions([before, ...below, ...italic, stop], [bar], [], (copy, source) =>
      sources.push(`${copy.text}<${source.text}`),
    );
    expect(sources).toEqual(["(<c", "c<c", " −<−", " a<a", ")/<c", "(<b", "b<b", " −<−", " a<a", ")<b"]);
    expect(out.filter((piece) => piece.isItalic === true).map((piece) => piece.text)).toEqual(["c", " a"]);
  });

  describe("what is no fraction keeps its items, the very same", () => {
    const unchanged = (items: readonly Item[], bars = [bar], bands: { top: number; bottom: number }[] = []): void => {
      expect(inlineStackedFractions(items, bars, bands)).toBe(items);
    };
    it("no text beside the bar: two lines and a rule between them (a signature line, a total)", () => {
      unchanged([...above, ...below]);
    });
    it("an underlined word over a word of the next line", () => {
      // The rule just under its own text, at its width; the next line at the pitch.
      const words = [item("See", 80, 500, 18), item("Annex", 102, 500, 28), item("Annex", 102, 487.4, 28)];
      unchanged(words, [{ y: 498.6, left: 102, right: 130 }]);
    });
    it("a rule wider than both pieces (a table's, a footnote's, an axis)", () => {
      unchanged([item("argument de", 300, 689.6, 61.7), ...above, ...below], [{ y: 692.67, left: 366, right: 451 }]);
    });
    it("a piece that goes on past the bar", () => {
      unchanged([before, ...above, item("suite", 423, 696.9, 24), ...below, stop]);
    });
    it("an exponent in a piece, a second bar over it, a radical", () => {
      unchanged([before, ...above, item("2", 419, 701, 2, 7), ...below, stop]);
      unchanged([before, ...above, ...below, stop], [bar, { y: 705, left: 396, right: 420 }]);
      unchanged([before, item("√ab", 396.6, 696.9, 23.4), ...below, stop]);
    });
    it("inside a detected grid, whose cells are read from the glyphs", () => {
      unchanged([before, ...above, ...below, stop], [bar], [{ top: 720, bottom: 600 }]);
    });
  });

  it("a hostile page of rules and items over one spot stays bounded, its items all kept", () => {
    const items = Array.from({ length: 20_000 }, (_, i) => item("a", 396 + (i % 20), 690 + (i % 7), 5));
    const bars = Array.from({ length: 5_000 }, (_, i) => ({ y: 692 + (i % 9) / 10, left: 396, right: 421 }));
    expect(inlineStackedFractions(items, bars, [])).toHaveLength(20_000);
  }, 5_000);
});
