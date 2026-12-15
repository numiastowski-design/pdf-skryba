/** The note-number families on facts: what each one takes and what it leaves to the general rule. */
import { describe, expect, it } from "vitest";

import { isFamilyNoteNumber, isFamilyTrailingCall } from "./index";

describe("word-spaced note number", () => {
  it("takes a number one space before its note (0.208 to 0.280 em measured)", () => {
    expect(isFamilyNoteNumber({ text: "58", gapEm: 0.277 })).toBe(true);
    expect(isFamilyNoteNumber({ text: "4", gapEm: 0.208 })).toBe(true);
  });

  it("leaves a raised letter, two spaces, and an item over its line", () => {
    // The general rule's guard: a raised smaller letter 0.30 em before a line follows nothing.
    expect(isFamilyNoteNumber({ text: "a", gapEm: 0.3 })).toBe(false);
    expect(isFamilyNoteNumber({ text: "45", gapEm: 0.554 })).toBe(false);
    expect(isFamilyNoteNumber({ text: "1234", gapEm: 0.25 })).toBe(false);
    expect(isFamilyNoteNumber({ text: "7", gapEm: -1 })).toBe(false);
  });
});

describe("note call touching the line's end", () => {
  it("takes a number that starts at its line's end or a hair past it, after a word (0 to 0.020 em measured)", () => {
    // Failure value: false (no family, the call stays a paragraph of its own).
    expect(isFamilyTrailingCall({ text: "5", gapEm: 0.017, hostEndsWithDigit: false })).toBe(true);
    expect(isFamilyTrailingCall({ text: "12", gapEm: 0, hostEndsWithDigit: false })).toBe(true);
  });

  it("leaves a grid's next value, a word, a gutter's distance and an item inside its line", () => {
    // Failure value: true for each.
    expect(isFamilyTrailingCall({ text: "2", gapEm: 0.01, hostEndsWithDigit: true })).toBe(false);
    expect(isFamilyTrailingCall({ text: "th", gapEm: 0.01, hostEndsWithDigit: false })).toBe(false);
    expect(isFamilyTrailingCall({ text: "1234", gapEm: 0.01, hostEndsWithDigit: false })).toBe(false);
    expect(isFamilyTrailingCall({ text: "6", gapEm: 0.9, hostEndsWithDigit: false })).toBe(false);
    expect(isFamilyTrailingCall({ text: "6", gapEm: 0.11, hostEndsWithDigit: false })).toBe(false);
    expect(isFamilyTrailingCall({ text: "6", gapEm: -0.01, hostEndsWithDigit: false })).toBe(false);
  });
});
