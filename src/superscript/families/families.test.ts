/** The note-number families on facts: what each one takes and what it leaves to the general rule. */
import { describe, expect, it } from "vitest";

import { isFamilyNoteNumber } from "./index";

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
