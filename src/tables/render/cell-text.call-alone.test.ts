/** A note call alone on its line of a cell, before a blank of the body's size (49-GrandSoissons-RPQS p6, header « Débits
 *  nominaux » with « (1) » under it, 18/12/2026): the blank says the baseline the call is raised over. */
import type { Fragment } from "doc-ir/internal";
import { describe, expect, it } from "vitest";

import { recomposeCellText } from "./cell-text";

const CELL = { left: 220, right: 313 };
/** One glyph per character, `width` each, from `x`. */
const glyphs = (text: string, x: number, y: number, height: number, width: number): Fragment[] =>
  [...text].map((char, k) => ({ text: char, x: x + k * width, y, width, height }));
const raisedText = (fragments: Fragment[]): string[] =>
  recomposeCellText(fragments, CELL, 9.96).map((line) => [...(line.raised ?? [])].map((glyph) => glyph.text).join(""));

describe("a note call alone on its line", () => {
  it("is raised over the blank that follows it, whole", () => {
    // Failure value: ["", ""] (the call, its line's only ink, was its own host).
    const call = [...glyphs("(1)", 263.52, 373.88, 6.48, 2.52), ...glyphs(" ", 271.08, 370.4, 9.96, 2.49)];
    expect(raisedText([...glyphs("Nominal", 231, 400, 9.96, 5), ...call])).toEqual(["", "(1)"]);
  });

  it("a small word before a blank, and a call with no blank, are not raised", () => {
    const word = [...glyphs("net", 263.52, 373.88, 6.48, 2.52), ...glyphs(" ", 271.08, 370.4, 9.96, 2.49)];
    expect(raisedText(word).join("")).toBe("");
    expect(raisedText(glyphs("(1)", 263.52, 373.88, 6.48, 2.52))).toEqual([""]);
  });
});
