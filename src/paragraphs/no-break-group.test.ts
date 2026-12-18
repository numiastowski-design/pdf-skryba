/** The first no-break group of a line (`./no-break-group.ts`): the words a word processor keeps together at a line end,
 *  measured on glyphs. Specimens: 14-policing-fr p35 « 45 services », p39 « (p. ex., », p51 « A » », 11-pmogo p7
 *  « 40 000 employés » (16/12/2026). */
import { describe, expect, it } from "vitest";

import { measureFirstGroupWidth } from "./no-break-group";

/** A line of glyphs, one per character, each `width` wide; a blank is `space` wide. Font size 12. */
const lineOf = (text: string, width = 6, space = 3, start = 72) => {
  let x = start;
  return [...text].map((character) => {
    const glyph = { text: character, x, width: character === " " ? space : width, height: 12 };
    x += glyph.width;
    return glyph;
  });
};

describe("measureFirstGroupWidth — the words kept together at a line end", () => {
  it("🔴 a number keeps the word after it (« 45 services »): number, blank, word", () => {
    // FAILS WITH (16/12/2026): Error: Failed to resolve import "./no-break-group" — no group was measured, only the
    // first word « 45 » (12 pt), which fitted the room left above and cut the sentence.
    expect(measureFirstGroupWidth(lineOf("45 services de police"))).toBe(12 + 3 + 48);
  });

  it("a number goes on through its thousands (« 40 000 employés »)", () => {
    expect(measureFirstGroupWidth(lineOf("40 000 employés et plus"))).toBe(12 + 3 + 18 + 3 + 48);
  });

  it("an opening guillemet keeps its word (« « impliqué »), an initial its next word (« (p. ex., »)", () => {
    expect(measureFirstGroupWidth(lineOf("« impliqué » du point"))).toBe(6 + 3 + 48 + 3 + 6);
    expect(measureFirstGroupWidth(lineOf("(p. ex., immobilisation"))).toBe(18 + 3 + 24);
  });

  it("a word keeps the closing mark set after it (« A » et »)", () => {
    expect(measureFirstGroupWidth(lineOf("A » et une"))).toBe(6 + 3 + 6);
  });

  it("🔴 a label keeps no colon: « Absences : 6 demi-journées » (18-Composition p1) opens on « Absences » alone", () => {
    // FAILS WITH (16/12/2026): AssertionError: expected 57 to be 48 — « Absences : » measured as one group no longer
    // fitted the room after a legend (54.4 pt in 54.3), and the line was glued to it.
    expect(measureFirstGroupWidth(lineOf("Absences : 6 demi-journées"))).toBe(48);
  });

  it("an ordinary word is its own group; a number with its comma, a sentence's year, stays alone", () => {
    expect(measureFirstGroupWidth(lineOf("services de police"))).toBe(48);
    expect(measureFirstGroupWidth(lineOf("2024, the year"))).toBe(30);
  });

  it("a gap wider than a word space is not a no-break space: a flattened table row keeps its first cell alone", () => {
    const row = [...lineOf("45"), ...lineOf("services", 6, 3, 72 + 12 + 40)];
    expect(measureFirstGroupWidth(row)).toBe(12);
  });

  it("leading blanks are skipped; no glyph gives 0 (unknown)", () => {
    expect(measureFirstGroupWidth(lineOf(" 45 services"))).toBe(12 + 3 + 48);
    expect(measureFirstGroupWidth([])).toBe(0);
  });
});

describe("measureFirstGroupWidth — a percentage keeps its word", () => {
  it("🔴 « 4% decrease » (55-PA p14); « 4%, » ends its group", () => {
    // FAILS WITH (18/12/2026): AssertionError: expected 12 to be 63 — « 4% » alone.
    expect(measureFirstGroupWidth(lineOf("4% decrease from"))).toBe(12 + 3 + 48);
    expect(measureFirstGroupWidth(lineOf("4%, the year"))).toBe(18);
    // A fact of a list (06-sshrcs p8). Failure value: 24 + 3 + 36.
    expect(measureFirstGroupWidth(lineOf("6.8% Prefer not"))).toBe(24);
  });
});

describe("measureFirstGroupWidth — a date is one group", () => {
  it("🔴 « 6 décembre 2024, » (16-exact p4) and « March 31st, 2020 » (10-pco p5)", () => {
    // FAILS WITH (16/12/2026): AssertionError: expected 57 to be 90 — the group stopped at « 6 décembre » (on the page
    // 63.4 pt), which fitted the 84.5 pt left after « Du 7 octobre 2024 au », and the sentence was cut before the date.
    expect(measureFirstGroupWidth(lineOf("6 décembre 2024, un ensemble"))).toBe(6 + 3 + 48 + 3 + 30);
    expect(measureFirstGroupWidth(lineOf("March 31st, 2020 implementation"))).toBe(30 + 3 + 30 + 3 + 24);
  });

  it("a year after a plain word stays apart: « in 2024 » is no group", () => {
    expect(measureFirstGroupWidth(lineOf("in 2024 the year"))).toBe(12);
  });
});
