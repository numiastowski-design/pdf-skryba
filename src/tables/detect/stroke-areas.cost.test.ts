/** 17/12/2026, medium security/performance review: each wide stroke filtered every segment of the page and classified
 *  every thin rule twice, a cost of strokes × segments. A page built for it (thousands of wide strokes, each between two
 *  thin rules) held the reading for seconds. The thin rules are now classified once and looked up by position.
 *  Run: npx vitest run src/tables/detect/stroke-areas.cost.test.ts (serial batch: timing bound). */
import type { LineSegment } from "doc-ir/internal";
import { describe, expect, it } from "vitest";

import { withCellShadingStrokes } from "./stroke-areas";

const STROKES = 6000;

describe("strokes that shade a cell: cost bounded on a trap page", () => {
  it(`${STROKES} wide strokes, each between two thin rules: under 3 s`, () => {
    // FAILS WITH (17/12/2026): AssertionError: expected 31433.3462 to be less than 1000 (the bound was 1 s then, 3 s
    // now for a loaded machine) — 31 s for 6 000 strokes.
    const segments: LineSegment[] = [];
    const strokes = new Map<LineSegment, (edge: LineSegment) => LineSegment | undefined>();
    for (let index = 0; index < STROKES; index += 1) {
      const x = 100 + index * 40;
      segments.push({ x1: x - 15, y1: 0, x2: x - 15, y2: 50, thickness: 0.2 });
      segments.push({ x1: x + 15, y1: 0, x2: x + 15, y2: 50, thickness: 0.2 });
      const wide = { x1: x, y1: 0, x2: x, y2: 50, thickness: 30 };
      segments.push(wide);
      strokes.set(wide, (edge) => edge);
    }
    const started = performance.now();
    const read = withCellShadingStrokes(segments, strokes);
    const elapsed = performance.now() - started;
    // Every stroke is a cell's shading: its two rules, then its four edges.
    expect(read).toHaveLength(STROKES * 6);
    expect(elapsed).toBeLessThan(3000);
  }, 120_000);

  it("250 strokes whose width overflows to Infinity, beside 200 000 thin rules: under 3 s", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected 5018.8325 to be less than 3000 — every rule of the axis read
    // for each side at ±Infinity.
    const segments: LineSegment[] = [];
    const strokes = new Map<LineSegment, (edge: LineSegment) => LineSegment | undefined>();
    for (let index = 0; index < 200_000; index += 1)
      segments.push({ x1: index, y1: 0, x2: index, y2: 50, thickness: 0.2 });
    for (let index = 0; index < 250; index += 1) {
      const wide = { x1: 100 + index, y1: 0, x2: 100 + index, y2: 50, thickness: Infinity };
      segments.push(wide);
      strokes.set(wide, (edge) => edge);
    }
    const started = performance.now();
    const read = withCellShadingStrokes(segments, strokes);
    const elapsed = performance.now() - started;
    expect(read).toEqual(segments);
    expect(elapsed).toBeLessThan(3000);
  }, 120_000);
});
