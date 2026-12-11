/**
 * Hostile inputs for the tables' cell regexes that were quadratic (sonarjs/super-linear-regex triage, 14/10/2026), the
 * module's own: moved here from the root `regex-linear-time.test.ts` (now `../../letter-spacing/`) on 11/12/2026, so that no test outside the tables
 * reads their files past the entry. Each case asserts the RESULT and a loose time bound; the time measured before the
 * fix is given per case.
 */
import { describe, expect, it } from "vitest";

import type { Fragment } from "../../layout";
import { recomposeCellText, type CellLine } from "./cell-text";
import { joinCellLines } from "./pdf-cell-paragraphs";

/** The bound of `../../letter-spacing/regex-linear-time.test.ts#LIMIT_MS`, where its two populations are written. */
const LIMIT_MS = 2_000;
const timed = <T>(fn: () => T): { value: T; ms: number } => {
  const start = performance.now();
  const value = fn();
  return { value, ms: performance.now() - start };
};

describe("linear-time cell regexes on hostile input", () => {
  it("cell join: a long inner whitespace run in the previous line", () => {
    // before the fix: 4.6 to 5.1 s
    const mk = (text: string, middle: number): CellLine => ({
      text,
      depth: 0,
      middle,
      endMiddle: middle,
      left: 0,
      right: 100,
      widest: 100,
      fontSize: 10,
      startFontSize: 10,
      firstWordWidth: 20,
    });
    const { value, ms } = timed(() => joinCellLines([mk(`a${" ".repeat(60_000)}b`, 90), mk("c", 80)], 100));
    expect(value).toHaveLength(1);
    expect(value[0]!.text.endsWith("b c")).toBe(true);
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it("cell recomposition: a wrapped line holding a long inner whitespace run", () => {
    // before the fix: 4.8 s at 60k (0.8 s at 20k)
    const n = 60_000;
    const glyphs = (text: string, y: number): Fragment[] =>
      [...text].map((ch, i) => ({ text: ch, x: i * 0.005, y, width: 0.005, height: 8 }));
    const cell = [...glyphs(`a${" ".repeat(n)}b`, 700), ...glyphs("c", 690)];
    const { value, ms } = timed(() => recomposeCellText(cell, { left: 0, right: n * 0.005 + 0.02 }));
    expect(value.map((l) => l.text.endsWith("b c") || l.text)).toEqual([true]);
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
