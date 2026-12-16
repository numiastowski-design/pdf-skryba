/**
 * Glyphs outside the page's view box (CropBox within MediaBox) make no run: the filter pdf.js applied in `getTextContent`
 * (worker `compareWithLastPosition`), which the runs built from our glyphs must keep (09/10/2026, choice B:
 * what the PDF hides is not taken). Tested through the published page in `pdf-invisible-text.test.ts`.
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

const glyph = (unicode: string): Record<string, unknown> => ({ unicode, width: 500, isSpace: unicode === " " });
const page = (x: number, y: number, text: string): NamedOperator[] => [
  { operator: "beginText", operands: null },
  { operator: "setFont", operands: ["f1", 10] },
  { operator: "setTextMatrix", operands: { a: 1, b: 0, c: 0, d: 1, e: x, f: y } },
  { operator: "showText", operands: [[...text].map(glyph)] },
  { operator: "endText", operands: null },
];

describe("glyphRuns — the view box", () => {
  const view = [0, 0, 300, 792] as const;

  it("a word wholly outside the view makes no run", () => {
    expect(readRunsFromOperators(page(400, 600, "outside"), { view }).map((r) => r.text)).toEqual([]);
  });

  it("a word that crosses the edge keeps its glyphs whose middle is inside (each 5 pt wide, edge at 300)", () => {
    // « straddle » starts at 280: the middles of the glyphs at 280, 285, 290, 295 (282.5 … 297.5) are in; the « d » at
    // 300 has its middle at 302.5, out. Until 16/12/2026 the ORIGIN decided (pdf.js's filter), and « strad » came out.
    expect(readRunsFromOperators(page(280, 600, "straddle"), { view }).map((r) => r.text)).toEqual(["stra"]);
  });

  it("a glyph whose ink lies mostly past the right edge makes no run (06-homes p1, a « T » 0.24 of 7.9 pt in)", () => {
    // « T » at 298, 5 pt wide: 2 pt in, 3 pt out; a viewer shows a sliver, never a letter.
    // FAILS WITH (16/12/2026): expected 'abT' to be 'ab' (the origin 298 is inside)
    const ops = [...page(280, 600, "ab"), ...page(298, 600, "T")];
    expect(
      readRunsFromOperators(ops, { view })
        .map((r) => r.text)
        .join("")
        .trim(),
    ).toBe("ab");
  });

  it("a glyph whose ink lies mostly before the left edge makes no run; one mostly inside stays", () => {
    const left = [0, 0, 300, 792] as const;
    // « x » from -3 to 2 (middle -0.5, out), « y » from -2 to 3 (middle 0.5, in).
    // FAILS WITH (16/12/2026): expected [ 'x' ] to deeply equal [] (its end 2 is past the edge)
    expect(readRunsFromOperators(page(-3, 600, "x"), { view: left }).map((r) => r.text)).toEqual([]);
    expect(readRunsFromOperators(page(-2, 600, "y"), { view: left }).map((r) => r.text)).toEqual(["y"]);
  });

  it("without a view nothing is cut", () => {
    expect(readRunsFromOperators(page(400, 600, "outside")).map((r) => r.text)).toEqual(["outside"]);
  });
});
