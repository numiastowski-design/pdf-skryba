/** The families of curved ink on their measured facts, and the facts on synthetic shapes. Each case has a failure value
 *  distinct from the expected one. */
import { describe, expect, it } from "vitest";

import { curveFactsOf, curveFamilyOf, type CurveFacts, type CurvedFill } from "./index";

/** The facts as measured on 14/12/2026 (`./index.ts`): one per population. */
const facts = (over: Partial<CurveFacts>): CurveFacts => ({
  fills: 1,
  largestSide: 5.04,
  offSquare: 0,
  farthestFromStroke: 0.05,
  groupOffSquareShare: 0,
  farthestFromCentre: 2.5,
  ...over,
});

/** A fill of these points, its box from them. */
const fill = (points: { x: number; y: number }[]): CurvedFill => ({
  xMin: Math.min(...points.map((p) => p.x)),
  xMax: Math.max(...points.map((p) => p.x)),
  yMin: Math.min(...points.map((p) => p.y)),
  yMax: Math.max(...points.map((p) => p.y)),
  shapes: [points],
});
/** The arc around (cx, cy) from angle `from` to `to` (radians), 8 chords per quarter turn. */
const arc = (cx: number, cy: number, r: number, from: number, to: number): { x: number; y: number }[] => {
  const steps = Math.max(1, Math.ceil(((to - from) / (Math.PI / 2)) * 8));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  });
};
/** A pie slice: apex, arc, back to the apex. */
const slice = (cx: number, cy: number, r: number, from: number, to: number): CurvedFill =>
  fill([{ x: cx, y: cy }, ...arc(cx, cy, r, from, to), { x: cx, y: cy }]);

describe("curve families on the measured facts (14/12/2026)", () => {
  it("a marker of 06 p38 is a point marker; a pie of 06 p82 a pie chart", () => {
    // Failure value: undefined (refused, as before the families).
    expect(curveFamilyOf(facts({}))?.name).toBe("point markers");
    expect(
      curveFamilyOf(
        facts({ fills: 2, largestSide: 210, offSquare: 90, farthestFromStroke: Infinity, farthestFromCentre: 0.15 }),
      )?.name,
    ).toBe("pie chart");
  });

  it("a bullet far from any stroke, the watermark's letters, the diagram's boxes: no family", () => {
    // Failure value: a family for the watermark (it swallowed 38-SOP p1 in the prototype).
    expect(curveFamilyOf(facts({ largestSide: 3.75, farthestFromStroke: 270 }))).toBeUndefined();
    expect(
      curveFamilyOf(
        facts({ fills: 9, largestSide: 100, offSquare: 20, farthestFromStroke: 40, farthestFromCentre: 113 }),
      ),
    ).toBeUndefined();
    expect(
      curveFamilyOf(
        facts({ fills: 3, largestSide: 80, offSquare: 54, groupOffSquareShare: 0.67, farthestFromCentre: 18 }),
      ),
    ).toBeUndefined();
  });
});

describe("curveFactsOf on shapes", () => {
  it("🔴 a pie of two slices: square, each slice touching the centre", () => {
    // FAILS WITH: Cannot find module './index' (no family of curved ink yet).
    const pie = [slice(100, 100, 50, 0, 1.2), slice(100, 100, 50, 1.2, 2 * Math.PI)];
    const measured = curveFactsOf(pie, []);
    expect(measured.fills).toBe(2);
    expect(measured.groupOffSquareShare).toBeLessThan(0.02);
    expect(measured.farthestFromCentre).toBeLessThan(0.01);
    expect(curveFamilyOf(measured)?.name).toBe("pie chart");
  });

  it("a marker's centre on a stroke, its box from its points (not its control points)", () => {
    const marker = { ...fill(arc(10, 10, 2.5, 0, 2 * Math.PI)), xMin: 0, xMax: 20 };
    const measured = curveFactsOf([marker], [{ x1: 0, y1: 10, x2: 20, y2: 10 }]);
    // Failure value: a side of 20 pt (the loose box), no marker.
    expect(measured.largestSide).toBeCloseTo(5, 5);
    expect(measured.farthestFromStroke).toBeCloseTo(0, 5);
  });
});
