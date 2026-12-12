/**
 * A tracked WORD inside an untracked line (sd-3764044 p2, 12/12/2026): PowerPoint spaces the letters of « peut être »
 * 0.07 to 0.10 em apart, in a line whose other words are set tight. The word gap of a cell (0.1 em) cut them into
 * « p e ut êtr e ». Geometry below is the document's, read glyph by glyph (height 10.6 pt).
 */

import { describe, expect, it } from "vitest";

import { joinGlyphs } from "./cell-words";
import type { Fragment } from "../../layout";

const HEIGHT = 10.6;
const at = (text: string, x: number, width: number): Fragment => ({ text, x, y: 452.58, width, height: HEIGHT });

/** The whole line of the cell, up to « … rendue peut être fixé », as painted (no space glyph: the word gaps are
 *  positions only). The line, not an excerpt: a short excerpt reads as a tracked LINE. */
const LINE: Fragment[] = [
  at("L", 28.25, 5.8),
  at("e", 34.05, 5.8),
  at("d", 44.45, 5.89),
  at("é", 50.25, 5.89),
  at("l", 56.05, 2.35),
  at("a", 58.25, 5.89),
  at("i", 64.24, 2.35),
  at("d", 71.05, 5.89),
  at("a", 76.85, 5.89),
  at("n", 82.84, 5.89),
  at("s", 88.43, 5.3),
  at("l", 98.45, 2.35),
  at("e", 101.25, 5.89),
  at("q", 107.05, 5.89),
  at("u", 113.24, 5.89),
  at("e", 119.04, 5.89),
  at("l", 125.03, 2.35),
  at("l", 131.68, 2.2),
  at("a", 133.88, 5.74),
  at("s", 144.27, 5.4),
  at("e", 149.67, 5.99),
  at("n", 155.66, 5.99),
  at("t", 161.28, 2.95),
  at("e", 164.27, 5.8),
  at("n", 170.07, 5.8),
  at("c", 175.67, 5.3),
  at("e", 180.88, 5.89),
  at("a", 191.08, 5.89),
  at("r", 196.88, 3.53),
  at("b", 200.47, 5.89),
  at("i", 206.46, 2.35),
  at("t", 208.67, 2.95),
  at("r", 211.65, 3.53),
  at("a", 215.25, 5.89),
  at("l", 221.05, 2.35),
  at("e", 223.25, 5.89),
  at("d", 233.7, 5.89),
  at("e", 239.5, 5.89),
  at("v", 245.3, 5.3),
  at("r", 250.5, 3.53),
  at("a", 254.1, 5.89),
  at("ê", 264.3, 5.8),
  at("t", 270.1, 2.85),
  at("r", 272.9, 3.53),
  at("e", 276.1, 5.89),
  at("r", 286.9, 3.53),
  at("e", 291.1, 5.89),
  at("n", 296.9, 5.89),
  at("d", 302.5, 5.89),
  at("u", 308.29, 5.89),
  at("e", 313.89, 5.89),
  at("p", 323.92, 5.89),
  at("e", 330.91, 5.89),
  at("u", 337.89, 5.89),
  at("t", 344.48, 2.95),
  at("ê", 352.93, 5.89),
  at("t", 359.72, 2.95),
  at("r", 363.71, 3.53),
  at("e", 368.3, 5.89),
  at("f", 379.52, 2.8),
  at("i", 382.32, 2.21),
  at("x", 384.33, 5.3),
  at("é", 389.13, 5.89),
];

/** Words one after the other, `gap` points between words, letters touching. */
const tight = (words: string[], gap: number): Fragment[] => {
  const out: Fragment[] = [];
  let x = 100;
  for (const word of words) {
    for (const ch of word) {
      out.push({ text: ch, x, y: 700, width: 5, height: 10 });
      x += 5;
    }
    x += gap;
  }
  return out;
};

describe("joinGlyphs — a tracked word inside an untracked line", () => {
  it("evenly spaced letters bounded by wider gaps are one word: « … rendue peut être fixé »", () => {
    expect(joinGlyphs(LINE)).toBe("Le délai dans lequel la sentence arbitrale devra être rendue peut être fixé");
  });

  it("counter-proof: one-letter words set tight are still cut, their stretch is bounded by touching letters: « il y a nous »", () => {
    expect(joinGlyphs(tight(["il", "y", "a", "nous"], 1.06))).toBe("il y a nous");
  });

  it("counter-proof: a word gap that stands alone keeps its cut: « la nationalité »", () => {
    expect(joinGlyphs(tight(["la", "nationalité"], 1.06))).toBe("la nationalité");
  });
});
