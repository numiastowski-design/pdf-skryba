/** The note-number families on facts: what each one takes and what it leaves to the general rule. */
import { describe, expect, it } from "vitest";

import { isFamilyNoteNumber, isFamilyTrailingCall } from "./index";

/** A raised item one space before its line, at the size and rise of a Word note number, but for what a case says. */
const note = (text: string, gapEm: number, sizeRatio = 0.67, riseEm = 0.35) => ({ text, gapEm, sizeRatio, riseEm });

describe("word-spaced note number", () => {
  it("takes a number one space before its note (0.208 to 0.280 em measured)", () => {
    expect(isFamilyNoteNumber(note("58", 0.277))).toBe(true);
    expect(isFamilyNoteNumber(note("4", 0.208))).toBe(true);
  });

  it("leaves a raised letter, two spaces, and an item over its line", () => {
    // The general rule's guard: a raised smaller letter 0.30 em before a line follows nothing.
    expect(isFamilyNoteNumber(note("a", 0.3))).toBe(false);
    expect(isFamilyNoteNumber(note("45", 0.554))).toBe(false);
    expect(isFamilyNoteNumber(note("1234", 0.25))).toBe(false);
    expect(isFamilyNoteNumber(note("7", -1))).toBe(false);
  });
});

describe("marked note", () => {
  it("takes « (1) », « (2) » and « * » before their note (0.205 to 0.471 em measured)", () => {
    // Failure value: false (the mark stays a paragraph of its own).
    expect(isFamilyNoteNumber(note("(1)", 0.258))).toBe(true);
    expect(isFamilyNoteNumber(note("(2)", 0.471))).toBe(true);
    expect(isFamilyNoteNumber(note("*", 0.205))).toBe(true);
  });

  it("leaves a word in brackets, a lone parenthesis, a gutter, the body's size and a mark on the baseline", () => {
    expect(isFamilyNoteNumber(note("(a)", 0.25))).toBe(false);
    expect(isFamilyNoteNumber(note(")", 0.25))).toBe(false);
    expect(isFamilyNoteNumber(note("(1)", 0.9))).toBe(false);
    expect(isFamilyNoteNumber(note("(1)", 0.25, 1))).toBe(false);
    expect(isFamilyNoteNumber(note("(1)", 0.25, 0.67, 0.1))).toBe(false);
  });
});

describe("large note number", () => {
  it("takes Word's number, two thirds of the body, before a smaller note (40-School p1)", () => {
    // Failure value: false.
    expect(isFamilyNoteNumber(note("1", 0.37, 0.893, 0.44))).toBe(true);
  });

  it("leaves a number nearly its line's size, one half an em up, two spaces off, and a word", () => {
    expect(isFamilyNoteNumber(note("1", 0.37, 0.909, 0.44))).toBe(false);
    expect(isFamilyNoteNumber(note("1", 0.37, 0.893, 0.5))).toBe(false);
    expect(isFamilyNoteNumber(note("1", 0.554, 0.893, 0.44))).toBe(false);
    expect(isFamilyNoteNumber(note("th", 0.37, 0.893, 0.44))).toBe(false);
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
