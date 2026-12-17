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
  slices: 0,
  arcResidual: Infinity,
  radiusSpread: Infinity,
  innerSpread: Infinity,
  turn: 0,
  explosionShare: Infinity,
  sliverReach: Infinity,
  pieces: 1,
  roundedPieces: 0,
  widthSpread: 0,
  heightSpread: 0,
  footSpread: 0,
  leftSpread: 0,
  piecesHoldingText: 0,
  fewestContours: 1,
  largestContour: 5.04,
  rowMates: 1,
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
        facts({
          fills: 2,
          largestSide: 210,
          offSquare: 90,
          farthestFromStroke: Infinity,
          slices: 2,
          arcResidual: 0.05,
          radiusSpread: 0.1,
          innerSpread: 0.1,
          turn: 1,
          explosionShare: 0,
          sliverReach: 0,
        }),
      )?.name,
    ).toBe("pie chart");
  });

  it("a bullet far from any stroke, the watermark's letters, the diagram's boxes: no family", () => {
    // Failure value: a family for the watermark (it swallowed 38-SOP p1 in the prototype).
    expect(curveFamilyOf(facts({ largestSide: 3.75, farthestFromStroke: 270 }))).toBeUndefined();
    expect(
      curveFamilyOf(
        facts({ fills: 9, largestSide: 100, offSquare: 20, farthestFromStroke: 40, pieces: 13, slices: 0 }),
      ),
    ).toBeUndefined();
    expect(
      curveFamilyOf(
        facts({
          fills: 3,
          largestSide: 80,
          offSquare: 54,
          pieces: 3,
          roundedPieces: 3,
          widthSpread: 0.4,
          heightSpread: 27.05,
          footSpread: 24.85,
          leftSpread: 160.4,
          piecesHoldingText: 0,
        }),
      ),
    ).toBeUndefined();
  });
});

describe("curveFactsOf on shapes", () => {
  it("🔴 a pie of two slices: one circle, a whole turn, the slices' centres together", () => {
    // FAILS WITH: Cannot find module './index' (no family of curved ink yet).
    const pie = [slice(100, 100, 50, 0, 1.2), slice(100, 100, 50, 1.2, 2 * Math.PI)];
    const measured = curveFactsOf(pie, []);
    expect(measured.slices).toBe(2);
    expect(measured.turn).toBeCloseTo(1, 3);
    expect(measured.explosionShare).toBeLessThan(0.01);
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

describe("rounded rectangles (14/12/2026: dgf p2's bars, 19-pmogo p10's boxes)", () => {
  /** A rectangle with rounded corners of radius `r`, as the reader chords it. */
  const rounded = (x: number, y: number, w: number, h: number, r: number): CurvedFill =>
    fill([
      ...arc(x + w - r, y + r, r, -Math.PI / 2, 0),
      ...arc(x + w - r, y + h - r, r, 0, Math.PI / 2),
      ...arc(x + r, y + h - r, r, Math.PI / 2, Math.PI),
      ...arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI),
    ]);
  const disc = (x: number, y: number, r: number): CurvedFill => fill(arc(x, y, r, 0, 2 * Math.PI));

  it("🔴 bars of one width on one axis are rounded bars; boxes holding words are rounded boxes", () => {
    // FAILS WITH: « expected undefined to be 'rounded bars' » (no family for rounded rectangles yet).
    const bars = [rounded(73, 492, 11.5, 6.7, 1.5), rounded(87, 492, 11.5, 20, 1.5), rounded(101, 492, 11.5, 40, 1.5)];
    expect(curveFamilyOf(curveFactsOf(bars, []))?.name).toBe("rounded bars");
    const boxes = [rounded(254, 327, 80, 26, 4.4), rounded(174, 314, 80, 53, 4.4)];
    const words = [
      { x: 290, y: 340 },
      { x: 210, y: 340 },
    ];
    expect(curveFamilyOf(curveFactsOf(boxes, [], words))?.name).toBe("rounded boxes");
  });

  it("a column of bullets lines up as well, but a disc is no rounded rectangle: no family", () => {
    const bullets = [disc(80, 500, 1.9), disc(80, 520, 1.9), disc(80, 540, 1.9)];
    const measured = curveFactsOf(bullets, []);
    // Failure value: « rounded bars » (three shapes of one height on one left side).
    expect(measured.roundedPieces).toBe(0);
    expect(curveFamilyOf(measured)).toBeUndefined();
  });

  it("🔴 boxes of one width on one foot, each holding words, are rounded boxes, read piece by piece (review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected 'rounded bars' to be 'rounded boxes' (bars came first).
    const row = [rounded(100, 300, 80, 40, 4), rounded(200, 300, 80, 40, 4), rounded(300, 300, 80, 40, 4)];
    const words = [
      { x: 140, y: 320 },
      { x: 240, y: 320 },
      { x: 340, y: 320 },
    ];
    const family = curveFamilyOf(curveFactsOf(row, [], words));
    expect(family?.name).toBe("rounded boxes");
    expect(family?.readsByPiece).toBe(true);
  });

  it("rounded boxes without their words are no diagram", () => {
    const boxes = [rounded(254, 327, 80, 26, 4.4), rounded(174, 314, 80, 53, 4.4)];
    // Failure value: « rounded boxes » (two empty rounded frames).
    expect(curveFamilyOf(curveFactsOf(boxes, []))).toBeUndefined();
  });
});

describe("pie charts beyond 06: a ring with a hole, slices pulled off the centre (no fixture has one: shapes built here)", () => {
  /** A ring slice: outer arc one way, inner arc back. */
  const ringSlice = (cx: number, cy: number, outer: number, inner: number, from: number, to: number): CurvedFill =>
    fill([...arc(cx, cy, outer, from, to), ...arc(cx, cy, inner, from, to).reverse()]);
  /** A slice pulled `by` points off the centre along its middle. */
  const pulled = (cx: number, cy: number, r: number, from: number, to: number, by: number): CurvedFill => {
    const middle = (from + to) / 2;
    return slice(cx + by * Math.cos(middle), cy + by * Math.sin(middle), r, from, to);
  };

  it("🔴 a donut of three slices is a pie chart", () => {
    const donut = [
      ringSlice(200, 300, 60, 30, 0, 2),
      ringSlice(200, 300, 60, 30, 2, 4.5),
      ringSlice(200, 300, 60, 30, 4.5, 2 * Math.PI),
    ];
    // FAILS WITH: « expected undefined to be 'pie chart' », no slice touches the centre.
    expect(curveFamilyOf(curveFactsOf(donut, []))?.name).toBe("pie chart");
  });

  it("🔴 a pie with every slice pulled 8 pt off its centre is a pie chart; one slice pulled alone too", () => {
    const exploded = [
      pulled(200, 300, 50, 0, 1.2, 8),
      pulled(200, 300, 50, 1.2, 3.5, 8),
      pulled(200, 300, 50, 3.5, 2 * Math.PI, 8),
    ];
    // FAILS WITH: « expected undefined to be 'pie chart' », the slices stand 8 pt from the group's centre.
    expect(curveFamilyOf(curveFactsOf(exploded, []))?.name).toBe("pie chart");
    const one = [pulled(200, 300, 50, 0, 1.2, 10), slice(200, 300, 50, 1.2, 2 * Math.PI)];
    expect(curveFamilyOf(curveFactsOf(one, []))?.name).toBe("pie chart");
  });

  it("slices that do not close a whole turn, or of two radii, are no pie", () => {
    // Failure value: « pie chart » for half a pie, and for two slices of different pies glued together.
    expect(curveFamilyOf(curveFactsOf([slice(200, 300, 50, 0, 1), slice(200, 300, 50, 1, 3)], []))).toBeUndefined();
    expect(
      curveFamilyOf(curveFactsOf([slice(200, 300, 50, 0, 2), slice(200, 300, 40, 2, 2 * Math.PI)], [])),
    ).toBeUndefined();
  });
});

describe("outlined labels (17/12/2026: 55-PA p11 and p14, axis labels drawn as their glyphs' outlines)", () => {
  /** A label of `glyphs` small closed contours, 5 pt each, from x `left` on a foot at `foot`. */
  const label = (left: number, foot: number, glyphs: number): CurvedFill => {
    const shapes = Array.from({ length: glyphs }, (_, i) => [
      { x: left + 6 * i, y: foot },
      { x: left + 6 * i + 5, y: foot },
      { x: left + 6 * i + 5, y: foot + 5 },
      { x: left + 6 * i, y: foot },
    ]);
    return { xMin: left, xMax: left + 6 * glyphs, yMin: foot, yMax: foot + 5, shapes };
  };
  const row = [label(100, 500, 9), label(150, 500, 9), label(200, 500, 9)];

  it("🔴 a label among a row of three alike is held: its contours small and many", () => {
    // FAILS WITH (17/12/2026): « expected undefined to be 'outlined labels' », the chart refused for its curves.
    expect(curveFamilyOf(curveFactsOf([row[0]!], [], [], row))?.name).toBe("outlined labels");
  });

  it("a label alone (a logo's lettering), or big letters (a watermark), is not held", () => {
    // Failure values: « outlined labels ».
    expect(curveFamilyOf(curveFactsOf([row[0]!], [], [], [row[0]!]))).toBeUndefined();
    const big = (left: number): CurvedFill => ({
      xMin: left,
      xMax: left + 90,
      yMin: 200,
      yMax: 290,
      shapes: [
        [
          { x: left, y: 200 },
          { x: left + 90, y: 200 },
          { x: left + 90, y: 290 },
          { x: left, y: 200 },
        ],
      ],
    });
    const letters = [big(0), big(100), big(200)];
    expect(curveFamilyOf(curveFactsOf([letters[0]!], [], [], letters))).toBeUndefined();
  });
});
