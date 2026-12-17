/** 17/12/2026, medium security/performance review: each wide stroke filtered every segment of the page and classified
 *  every thin rule twice, a cost of strokes × segments. A page built for it (thousands of wide strokes, each between two
 *  thin rules) held the reading for seconds. The thin rules are now classified once and looked up by position, and a
 *  page of more than `MAX_SHADING_STROKES` wide strokes reads none as a cell's shading.
 *  Run: npx vitest run src/tables/detect/stroke-areas.cost.test.ts (serial batch: timing bound). */
import type { LineSegment } from "doc-ir/internal";
import { describe, expect, it } from "vitest";

import { withCellShadingStrokes } from "./stroke-areas";

const STROKES = 250;

describe("strokes that shade a cell: cost bounded on a trap page", () => {
  it(`${STROKES} wide strokes, each between two thin rules, among 400 000 other rules: under 3 s`, () => {
    // FAILS WITH (17/12/2026): AssertionError: expected 31433.3462 to be less than 1000 — 31 s for 6 000 strokes, the
    // trap's first form. Since `MAX_SHADING_STROKES` (256) it holds 250 strokes among 400 000 rules, measured on the code
    // before the fix: AssertionError: expected 17047.3412 to be less than 3000.
    const segments: LineSegment[] = [];
    const strokes = new Map<LineSegment, (edge: LineSegment) => LineSegment | undefined>();
    for (let index = 0; index < 400_000; index += 1)
      segments.push({ x1: 0, y1: 1000 + index, x2: 50, y2: 1000 + index, thickness: 0.2 });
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
    expect(read).toHaveLength(400_000 + STROKES * 6);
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

  it(`6000 wide strokes at ONE x, 6000 thin rules on each side: under 3 s`, () => {
    // FAILS WITH (17/12/2026): AssertionError: expected 5466.3493 to be less than 3000 — each stroke read the whole pile
    // of rules at its x, and sorted it twice.
    const segments: LineSegment[] = [];
    const strokes = new Map<LineSegment, (edge: LineSegment) => LineSegment | undefined>();
    for (let index = 0; index < 6000; index += 1) {
      const [low, high] = [index * 0.01, 50 + index * 0.01];
      segments.push({ x1: 85, y1: low, x2: 85, y2: high, thickness: 0.2 });
      segments.push({ x1: 115, y1: low, x2: 115, y2: high, thickness: 0.2 });
      const wide = { x1: 100, y1: low, x2: 100, y2: high, thickness: 30 };
      segments.push(wide);
      strokes.set(wide, (edge) => edge);
    }
    const started = performance.now();
    const read = withCellShadingStrokes(segments, strokes);
    const elapsed = performance.now() - started;
    // Past `MAX_SHADING_STROKES`, every stroke keeps its centre line.
    expect(read).toEqual(segments);
    expect(elapsed).toBeLessThan(3000);
  }, 120_000);

  it("250 wide strokes at ONE x, 50 000 thin rules on each side: under 3 s", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected [ …(101000) ] to deeply equal [ …(100250) ] — in 7.4 s, every
    // side filtering and sorting its 50 000 rules (the strokes were read as shadings).
    const segments: LineSegment[] = [];
    const strokes = new Map<LineSegment, (edge: LineSegment) => LineSegment | undefined>();
    for (let index = 0; index < 50_000; index += 1) {
      const [low, high] = [index * 0.001, 50 + index * 0.001];
      segments.push({ x1: 85, y1: low, x2: 85, y2: high, thickness: 0.2 });
      segments.push({ x1: 115, y1: low, x2: 115, y2: high, thickness: 0.2 });
    }
    for (let index = 0; index < 250; index += 1) {
      const wide = { x1: 100, y1: index * 0.01, x2: 100, y2: 50 + index * 0.01, thickness: 30 };
      segments.push(wide);
      strokes.set(wide, (edge) => edge);
    }
    const started = performance.now();
    const read = withCellShadingStrokes(segments, strokes);
    const elapsed = performance.now() - started;
    // Past `MAX_RULES_PER_SIDE` along a side, the stroke is read as no shading: it keeps its centre line.
    expect(read).toEqual(segments);
    expect(elapsed).toBeLessThan(3000);
  }, 120_000);
});
