/**
 * Hostile inputs for regexes that were quadratic (sonarjs/super-linear-regex triage, 14/10/2026). Each case asserts
 * the RESULT and a loose time bound; the time measured before the fix is given per case.
 * The cases of the PDF reader's own functions: until 19/11/2026 they sat with the publisher's app's cases, in one file.
 * The tables' cell cases are the module's own since 11/12/2026 (`tables/render/regex-linear-time.test.ts`).
 * Run: npx vitest run --project=pdf-serial packages/reader/src/regex-linear-time.test.ts
 */
import { describe, expect, it } from "vitest";

import type { GlyphFragment } from "./extractor/glyph-positions";
import { computeRespacedText } from "./letter-spacing";
import type { PdfTextRun } from "./extractor/pdf-source";

/**
 * Starting value to calibrate (10/11/2026). Two populations:
 *  - healthy code: most cases under 7 ms at DOUBLE size; `recomposeCellText` 180 to 765 ms on one input, and 790.8 ms
 *    in a red CI run on unchanged code;
 *  - the defect: 4 100 to 6 700 ms, noted per case on 14/10/2026 and not re-measured.
 * 500 ms sat under the healthy worst case. This bound WAS raised: 2 000 ms is about 2.5 x the worst healthy time and 2 x
 * under the fastest defect. The margin is thin: external load tripling 790 ms would reach 2 370 ms.
 * Tried and dropped the same day: a ratio between sizes n and 2n. Most cases stay under measurement noise, the first
 * call is cold and the second warm, and a ratio only means something when what is doubled dominates the measure.
 */
const LIMIT_MS = 2_000;
const glyph = (text: string, x: number): GlyphFragment => ({
  text,
  x,
  y: 700,
  width: 12,
  height: 20,
  matrix: { a: 20, b: 0, c: 0, d: 20, e: x, f: 700 },
  runId: 0,
  isSpace: false,
  paintCount: 1,
  isStroked: false,
});
const run = (text: string, x: number, width: number): PdfTextRun => ({
  text,
  x,
  y: 700,
  width,
  height: 20,
  fontSize: 20,
  matrix: { a: 20, b: 0, c: 0, d: 20, e: x, f: 700 },
  fontId: undefined,
  weight: "normal",
  isRotated: false,
  hasEOL: false,
  markedContentId: undefined,
  isArtifact: false,
});
const timed = <T>(fn: () => T): { value: T; ms: number } => {
  const start = performance.now();
  const value = fn();
  return { value, ms: performance.now() - start };
};

describe("linear-time regexes on hostile input", () => {
  it("letter-spaced run: a long inner whitespace run", () => {
    // before the fix: 4.1 to 4.4 s
    const text = `P a g e${" ".repeat(60_000)}x`;
    const glyphs = [..."Page"].map((t, i) => glyph(t, 100 + i * 17)).concat(glyph("x", 400));
    const { value, ms } = timed(() => computeRespacedText(run(text, 100, 400), glyphs));
    expect(value).toBe("Pagex");
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
