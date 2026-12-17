/**
 * The text runs of a page built from OUR glyphs, not from pdf.js's former `getTextContent()` (the design of PDF text from
 * glyphs, option decided on 13/10/2026). Each case is a rule of that design, fed as named operators, the shape
 * `decodeOperators` gives.
 */

import { describe, expect, it } from "vitest";

import type { NamedOperator } from "./glyph-positions";
import { readRunsFromOperators as readRunsWith } from "./glyph-runs";
import { PAGE_READING_RULES } from "./pdf-read";

/** The runs of the operators under the page flow's rules (`PAGE_READING_RULES.runs`), or the options' own. */
const readRunsFromOperators = (
  ops: Parameters<typeof readRunsWith>[0],
  options: Partial<Parameters<typeof readRunsWith>[1]> = {},
): ReturnType<typeof readRunsWith> => readRunsWith(ops, { rules: PAGE_READING_RULES.runs, ...options });

const glyph = (unicode: string, width: number, isSpace = false): Record<string, unknown> => ({
  originalCharCode: unicode.charCodeAt(0),
  fontChar: unicode,
  unicode,
  accent: null,
  width,
  isSpace,
  isInFont: true,
});

const show = (text: string, width = 500): NamedOperator => ({
  operator: "showText",
  operands: [[...text].map((c) => glyph(c, width, c === " "))],
});
const font = (name: string, size = 10): NamedOperator => ({ operator: "setFont", operands: [name, size] });
const at = (x: number, y: number): NamedOperator => ({
  operator: "setTextMatrix",
  operands: { a: 1, b: 0, c: 0, d: 1, e: x, f: y },
});
const BT: NamedOperator = { operator: "beginText", operands: null };
const ET: NamedOperator = { operator: "endText", operands: null };

const textsOf = (ops: NamedOperator[]): string[] => readRunsFromOperators([BT, ...ops, ET]).map((r) => r.text);

describe("glyphRuns — where a run closes", () => {
  it("one font, glyphs side by side: one run", () => {
    expect(textsOf([font("f1"), at(100, 700), show("abc")])).toEqual(["abc"]);
  });

  it("a font change closes the run, and the next run starts exactly where the last glyph's advance ends (« é » + « lectrique », fixture 48)", () => {
    const runs = readRunsFromOperators([BT, font("f2"), at(100, 700), show("é"), font("f1"), show("lectrique"), ET]);
    expect(runs.map((r) => r.text)).toEqual(["é", "lectrique"]);
    expect(runs.map((r) => r.fontId)).toEqual(["f2", "f1"]);
    expect(runs[1]!.x).toBeCloseTo(runs[0]!.x + runs[0]!.width, 6);
  });

  it("a size change closes the run", () => {
    expect(textsOf([font("f1", 10), at(100, 700), show("ab"), font("f1", 12), show("cd")])).toEqual(["ab", "cd"]);
  });

  it("a gap wider than 0.6 em closes the run (columns and cells keep their edges)", () => {
    // 10 pt font: 0.6 em = 6 pt. « ab » ends at 110; the next glyph starts at 117.
    expect(textsOf([font("f1"), at(100, 700), show("ab"), at(117, 700), show("cd")])).toEqual(["ab", "cd"]);
  });

  it("a step back of more than 0.2 em closes the run", () => {
    expect(textsOf([font("f1"), at(100, 700), show("ab"), at(107, 700), show("cd")])).toEqual(["ab", "cd"]);
  });

  it("a baseline a line lower closes the run", () => {
    expect(textsOf([font("f1"), at(100, 700), show("ab"), at(110, 688), show("cd")])).toEqual(["ab", "cd"]);
  });

  it("a superscript raised by the text rise at the same size stays in the run (defect H, 22/09/2026)", () => {
    const runs = textsOf([
      font("f1"),
      at(100, 700),
      show("18"),
      { operator: "setTextRise", operands: [3] },
      show("th"),
      { operator: "setTextRise", operands: [0] },
      show(" May"),
    ]);
    expect(runs).toEqual(["18th May"]);
  });

  it("a change of stroking (fake bold, mode 2) closes the run: its weight is read on its first glyph (10-lpc p38-p39, 17/12/2026)", () => {
    // « Note: » stroked, then the rest of the line filled only, same font, glued: one run made the whole line bold.
    // FAILS WITH (17/12/2026): expected [ 'Note: We' ] to deeply equal [ 'Note:', ' ', 'We' ]
    const mode = (value: number): NamedOperator => ({ operator: "setTextRenderingMode", operands: [value] });
    expect(textsOf([font("f1"), at(100, 700), mode(2), show("Note:"), mode(0), show(" We")])).toEqual([
      "Note:",
      " ",
      "We",
    ]);
  });

  it("a marked-content boundary closes the run, and each run carries its own marked content", () => {
    const runs = readRunsFromOperators([
      BT,
      font("f1"),
      at(100, 700),
      { operator: "beginMarkedContentProps", operands: ["Artifact", null] },
      show("12"),
      { operator: "endMarkedContent", operands: null },
      show("ab"),
      ET,
    ]);
    expect(runs.map((r) => [r.text, r.isArtifact])).toEqual([
      ["12", true],
      ["ab", false],
    ]);
  });
});

describe("glyphRuns — where a run gets a space", () => {
  it("a blank glyph of the document is a space", () => {
    expect(textsOf([font("f1"), at(100, 700), show("ab cd")])).toEqual(["ab cd"]);
  });

  it("a gap over 0.1 em with no blank glyph is a space (Poppler's rule, TextOutputDev.cc l. 2773)", () => {
    // « ab » ends at 110; « cd » starts 1.5 pt later = 0.15 em.
    expect(textsOf([font("f1"), at(100, 700), show("ab"), at(111.5, 700), show("cd")])).toEqual(["ab cd"]);
  });

  it("a gap of 0.1 em or less is no space", () => {
    expect(textsOf([font("f1"), at(100, 700), show("ab"), at(110.5, 700), show("cd")])).toEqual(["abcd"]);
  });

  it("a caller passes its own word gap: 0.15 em is no space under a 0.2 em gap", () => {
    const ops = [BT, font("f1"), at(100, 700), show("ab"), at(111.5, 700), show("cd"), ET];
    expect(
      readRunsFromOperators(ops, { rules: { ...PAGE_READING_RULES.runs, wordGapEm: 0.2 } }).map((r) => r.text),
    ).toEqual(["abcd"]);
  });

  // Bench of 14/10/2026: a blank dropped where a run closes glued « Version 4Page 3 of 9 » (doc 38, its footer no longer
  // seen as repeated) and « 3.Indicateurs » (doc 49). pdf.js emitted that blank as an item of its own; so do we, ONE per cut.
  it("blanks between two runs that a cut separates become one blank run, as pdf.js emitted", () => {
    expect(
      textsOf([font("f1"), at(100, 700), show("ab"), font("f2"), show("  "), font("f1"), at(140, 700), show("cd")]),
    ).toEqual(["ab", " ", "cd"]);
  });

  it("a font change right after a blank keeps the blank between the two runs (« 3. Indicateurs », doc 49)", () => {
    expect(textsOf([font("f2"), at(100, 700), show("3. "), font("f5"), show("Indicateurs")])).toEqual([
      "3.",
      " ",
      "Indicateurs",
    ]);
  });

  it("a wide gap after a blank keeps the blank between the two runs (« Version 4 Page 3 of 9 », doc 38)", () => {
    expect(textsOf([font("f1"), at(56.7, 800), show("Version 4 "), at(498, 800), show("Page 3 of 9")])).toEqual([
      "Version 4",
      " ",
      "Page 3 of 9",
    ]);
  });

  it("blanks at the end of one run and in another font make ONE blank run, never two", () => {
    expect(
      textsOf([font("f1"), at(100, 700), show("ab "), font("f2"), show(" "), font("f1"), at(140, 700), show("cd")]),
    ).toEqual(["ab", " ", "cd"]);
  });

  it("a blank that starts the run after a wide gap is kept between the two", () => {
    expect(textsOf([font("f1"), at(100, 700), show("ab"), at(200, 700), show(" cd")])).toEqual(["ab", " ", "cd"]);
  });

  it("no blank run at a line change", () => {
    expect(textsOf([font("f1"), at(100, 700), show("ab "), at(100, 680), show("cd")])).toEqual(["ab", "cd"]);
  });

  // Counter-review of 14/10/2026: a line change that comes with a font change is still a line change, so no blank run.
  it("no blank run across a line change that also changes font (blank at the end of the first line)", () => {
    expect(textsOf([font("f1"), at(100, 700), show("ab "), font("f2"), at(100, 680), show("cd")])).toEqual([
      "ab",
      "cd",
    ]);
  });

  it("no blank run across a line change that also changes font (blank at the start of the next line)", () => {
    expect(textsOf([font("f1"), at(100, 700), show("ab"), font("f2"), at(100, 680), show(" cd")])).toEqual([
      "ab",
      "cd",
    ]);
  });

  // Fixture 25 (diagnosis of 14/10/2026): a « fi » ligature is followed by a blank glyph drawn back over it, then « cheur »;
  // a viewer shows « afficheur ». A blank that steps back over the previous letter is no space.
  it("a blank drawn back over the previous letter makes no blank run (« l'affi cheur », fixture 25)", () => {
    expect(
      textsOf([font("f1"), at(100, 700), show("ab"), at(107.5, 700), show(" "), at(110, 700), show("cd")]),
    ).toEqual(["ab", "cd"]);
  });

  it("no run is made of blanks only when no letter follows them", () => {
    expect(textsOf([font("f1"), at(100, 700), show("ab  ")])).toEqual(["ab"]);
  });
});

describe("glyphRuns — what a run carries", () => {
  it("origin, size and width come from the glyphs; the font is the `Tf` name", () => {
    const [run] = readRunsFromOperators([BT, font("g_d0_f1", 10), at(100, 700), show("abcd"), ET]);
    expect(run).toMatchObject({
      text: "abcd",
      x: 100,
      y: 700,
      fontSize: 10,
      fontId: "g_d0_f1",
      isRotated: false,
    });
    expect(run!.width).toBeCloseTo(20, 6);
  });

  it("a ligature presentation form is published as its letters", () => {
    expect(textsOf([font("f1"), at(100, 700), show("ﬁn")])).toEqual(["fin"]);
  });

  it("a glyph a viewer does not show makes no run (text rendering mode 3)", () => {
    expect(
      textsOf([
        font("f1"),
        at(100, 700),
        { operator: "setTextRenderingMode", operands: 3 },
        show("hidden"),
        { operator: "setTextRenderingMode", operands: 0 },
        at(200, 700),
        show("shown"),
      ]),
    ).toEqual(["shown"]);
  });
});

describe("SYNTHETIC italic: a shear of the text matrix (05/11/2026)", () => {
  // A caption written in the same font as the rest and slanted by the text matrix: an italic the PDF declares by its
  // geometry, not by its font. A rotation (b ≠ 0) is not one.
  const sheared = (x: number, y: number, c: number, b = 0): NamedOperator => ({
    operator: "setTextMatrix",
    operands: { a: 1, b, c, d: 1, e: x, f: y },
  });

  it("🔴 a sheared fragment is italic, an upright one is not", () => {
    const runs = readRunsFromOperators([
      BT,
      font("F5", 8),
      at(10, 100),
      show("dont"),
      sheared(40, 100, 0.19),
      show("Adieu"),
      ET,
    ]);
    expect(runs.map((r) => `${r.text}:${String(r.isItalic)}`)).toEqual(["dont:false", "Adieu:true"]);
  });

  it("a rotation is not an italic", () => {
    const runs = readRunsFromOperators([
      BT,
      font("F5", 8),
      { operator: "setTextMatrix", operands: { a: 0, b: 1, c: -1, d: 0, e: 10, f: 100 } },
      show("vertical"),
      ET,
    ]);
    expect(runs.map((r) => r.isItalic)).toEqual([false]);
  });
});

describe("glyphRuns — a run keeps the colour its glyphs are filled with (14/12/2026, a chart's white labels)", () => {
  const fill = (hex: string): NamedOperator => ({ operator: "setFillRGBColor", operands: [hex] });

  it("🔴 a run filled in one colour carries it; a black run carries none", () => {
    const runs = readRunsFromOperators([
      BT,
      font("f1"),
      fill("#C00000"),
      at(100, 700),
      show("18%"),
      fill("#000000"),
      at(200, 700),
      show("Yes"),
      ET,
    ]);
    // FAILS WITH: « expected [ undefined, undefined ] to deeply equal [ '#c00000', undefined ] », the colour not kept.
    expect(runs.map((run) => run.color)).toEqual(["#c00000", undefined]);
  });

  it("a run whose glyphs change colour carries none: no colour is guessed", () => {
    const runs = readRunsFromOperators([
      BT,
      font("f1"),
      fill("#c00000"),
      at(100, 700),
      show("ab"),
      fill("#00b050"),
      show("cd"),
      ET,
    ]);
    // Failure value: the first glyph's colour on all four.
    expect(runs.map((run) => [run.text, run.color])).toEqual([["abcd", undefined]]);
  });
});
