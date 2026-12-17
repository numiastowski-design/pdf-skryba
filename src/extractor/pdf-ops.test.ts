/**
 * The ARGUMENT SHAPES inherited from pdf.js (removed on 01/11/2026; our reader reproduces them), pinned here and nowhere else.
 *
 * This file is the counterpart of `pdf-ops.ts`: it carries the REAL
 * encodings measured on documents, so that the day one of them
 * changes, it is THIS test that fails — not coordinates
 * silently wrong in a published page.
 *
 * They used to live as test data of `glyph-positions`, mixed with the
 * reconstruction logic. Moved on 14/09/2026: a single
 * place knows how pdf.js encoded its arguments.
 */

import { describe, expect, it } from "vitest";

import {
  decodeOperators,
  decodePathSubpaths,
  flattenFillOutlines,
  flattenPathSubpaths,
  HiddenLayerStack,
  readPathOperand,
  type PdfOperator,
} from "./pdf-ops";

/** A minimal `OPS`, written by hand: this test does not load pdf.js. */
const OPS = {
  save: 10,
  restore: 11,
  transform: 12,
  setTextMatrix: 42,
  moveText: 40,
  setFont: 37,
  showText: 44,
  constructPath: 91,
  stroke: 20,
  fill: 22,
  eoFill: 23,
};

const list = (pairs: [number, unknown][]): { fnArray: number[]; argsArray: unknown[] } => ({
  fnArray: pairs.map(([code]) => code),
  argsArray: pairs.map(([, args]) => args),
});

describe("decodeOps — the numeric fnArray of pdf.js → named operations", () => {
  it("names the operations by their code", () => {
    expect(
      decodeOperators(
        list([
          [10, null],
          [11, null],
        ]),
        OPS,
      ),
    ).toEqual<PdfOperator[]>([
      { operator: "save", operands: null },
      { operator: "restore", operands: null },
    ]);
  });

  it("IGNORES an unknown code rather than inventing a name", () => {
    // The stream contains operators that do not concern us (colours,
    // images). Naming them "unknown" would make `buildGlyphFragments` throw, which
    // only throws on what LOOKS like text.
    expect(
      decodeOperators(
        list([
          [999, [1]],
          [10, null],
        ]),
        OPS,
      ),
    ).toEqual<PdfOperator[]>([{ operator: "save", operands: null }]);
  });
});

describe("decodeOps — THE NORMALISATION OF MATRICES, the decoding that produced NaNs", () => {
  const six = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 };

  it("six flat numbers", () => {
    expect(decodeOperators(list([[12, [1, 2, 3, 4, 5, 6]]]), OPS)[0]).toEqual({ operator: "transform", operands: six });
  });

  it("MEASURED: an object with numeric keys WRAPPED in an array", () => {
    // The real shape pdf.js returned for `setTextMatrix`:
    //   `setTextMatrix -> [{"0":1,"1":0,"2":0,"3":1,"4":0,"5":0}]`
    // `args as number[]` gives `undefined` everywhere there — one of the two causes
    // of the `NaN`s of the first reconstruction (09/09/2026).
    const wrapped = [{ 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: 6 }];
    expect(decodeOperators(list([[42, wrapped]]), OPS)[0]).toEqual({ operator: "setTextMatrix", operands: six });
  });

  it("a Float32Array, wrapped or not", () => {
    const f32 = Float32Array.from([1, 2, 3, 4, 5, 6]);
    expect(decodeOperators(list([[12, f32]]), OPS)[0]).toEqual({ operator: "transform", operands: six });
    expect(decodeOperators(list([[12, [f32]]]), OPS)[0]).toEqual({ operator: "transform", operands: six });
  });

  it("THE READING IS INDEXED, NEVER BASED ON `.length`", () => {
    // A `Float32Array` has a length, an object with numeric keys does not,
    // and both shapes are met. We check what we need — six
    // numbers at indices 0 to 5 — not the type of the container. An array of more
    // than six numbers is therefore accepted on its first six.
    expect(decodeOperators(list([[12, [1, 2, 3, 4, 5, 6, 7, 8]]]), OPS)[0]).toEqual({
      operator: "transform",
      operands: six,
    });
  });

  it("THROWS on an unrecognised shape, rather than returning a partial matrix", () => {
    // Returning wrong coordinates silently is exactly what we refuse
    // everywhere else: a page published on an invented geometry reads
    // without anyone noticing.
    expect(() => decodeOperators(list([[12, [1, 2, 3]]]), OPS)).toThrow(/unrecognized argument shape/);
    expect(() => decodeOperators(list([[42, "pas une matrice"]]), OPS)).toThrow(/unrecognized argument shape/);
    expect(() => decodeOperators(list([[42, [1, 2, 3, 4, 5, null]]]), OPS)).toThrow(/unrecognized argument shape/);
  });

  it("does NOT touch the arguments of other operations", () => {
    expect(
      decodeOperators(
        list([
          [40, [763, -90]],
          [37, ["g_d0_f1", 75]],
        ]),
        OPS,
      ),
    ).toEqual<PdfOperator[]>([
      { operator: "moveText", operands: [763, -90] },
      { operator: "setFont", operands: ["g_d0_f1", 75] },
    ]);
  });
});

describe("readPathArg — the shape of `constructPath`, unwrapping included", () => {
  it("MEASURED: the segments are WRAPPED in a one-element array", () => {
    // `args = [paintOp, [packedSegments], minMax]` — `args[1][0]`, never
    // `args[1]`. Established empirically on 04/09/2026, undocumented upstream.
    // This unwrapping lived as a comment at two call sites and was tested
    // nowhere: it is exactly the knowledge that a version bump breaks
    // without anything saying so.
    const packed = [0, 50, 500, 1, 250, 500];
    expect(readPathOperand([20, [packed], [50, 500, 250, 500]])).toEqual({
      paintOperator: 20,
      subpaths: [
        [
          { x: 50, y: 500 },
          { x: 250, y: 500 },
        ],
      ],
      minMax: [50, 500, 250, 500],
    });
  });

  it("MEASURED: a path WITHOUT segments (`args[1][0] === null`) returns zero sub-paths, it does not throw", () => {
    // 14 of the 34 `constructPath` of the corpus are in this case. The old code never
    // saw it: it decoded after filtering on the painting
    // operation. It is the oracle that found it, by stumbling on it.
    expect(readPathOperand([20, [null], undefined])).toEqual({ paintOperator: 20, subpaths: [] });
  });

  it("also accepts the UNWRAPPED shape, in case it changes (never observed: 34 out of 34 are wrapped)", () => {
    expect(readPathOperand([20, [0, 10, 20], undefined]).subpaths).toEqual([[{ x: 10, y: 20 }]]);
  });

  it("`minMax` is optional", () => {
    expect(readPathOperand([22, [[0, 10, 20]]]).minMax).toBeUndefined();
    expect(readPathOperand([22, [[0, 10, 20]], null]).minMax).toBeUndefined();
  });

  it("MEASURED: `minMax` is a Float32Array, and dropping it makes the colour discs disappear", () => {
    // 20 out of 20 of those that carry one. `Array.isArray` returns `false` there — and
    // the detection of colour discs rests ENTIRELY on this box:
    // a disc is a path with curves that `decodePathSubpaths` refuses, so
    // `minMax` is the only trace of its footprint.
    const mm = Float32Array.from([10, 20, 30, 40]);
    expect(readPathOperand([22, [[0, 1, 2]], mm]).minMax).toEqual([10, 20, 30, 40]);
  });

  it("THROWS on an unrecognised shape rather than returning an empty path", () => {
    // An empty path would be indistinguishable from a path without segments: the
    // detector would conclude "no border" instead of "I do not know".
    expect(() => readPathOperand("pas un chemin")).toThrow(/unrecognized argument shape/);
    expect(() => readPathOperand([])).toThrow(/unrecognized argument shape/);
  });

  it("NAMES the painting operation — it lives in the same code space as `OPS`", () => {
    // `args[0]` of `constructPath` is literally `OPS.stroke`, `OPS.fill`…
    // (checked on 04/09/2026 by printing the two side by side). Naming it here
    // saves the consumer from needing `OPS` to classify a painting,
    // and it is what lets `walkPage` become pure.
    expect(readPathOperand([20, [[0, 1, 2]]], OPS).paint).toBe("stroke");
    expect(readPathOperand([22, [[0, 1, 2]]], OPS).paint).toBe("fill");
  });

  it("an UNKNOWN painting code returns `undefined`, not an error", () => {
    // A clipping path alone is never painted: it has no painting
    // name, and that is not an anomaly.
    expect(readPathOperand([777, [[0, 1, 2]]], OPS).paint).toBeUndefined();
    // Without a code table, no name — the shape stays readable all the same.
    expect(readPathOperand([20, [[0, 1, 2]]]).paint).toBeUndefined();
    expect(readPathOperand([20, [[0, 1, 2]]]).paintOperator).toBe(20);
  });

  it("`decodeOperators` normalises `constructPath` as it normalises matrices", () => {
    const decoded = decodeOperators({ fnArray: [91], argsArray: [[20, [[0, 1, 2]], undefined]] }, OPS)[0];
    expect(decoded).toEqual({
      operator: "constructPath",
      operands: { paintOperator: 20, paint: "stroke", subpaths: [[{ x: 1, y: 2 }]] },
    });
  });
});

/**
 * THE ENCODING OF THE SEGMENTS — `0` = moveTo (2 coordinates), `1` = lineTo (2),
 * `4` = closePath (none). Checked empirically on 04/09/2026 against the real
 * operator list of the installed version, **undocumented upstream**.
 *
 * These cases come from `tables/detect/pdf-table-detector.test.ts` (14/09/2026): they
 * tested a pdf.js format decoder from a file that tests a
 * detector, and the function itself lived in `layout/geometry.ts`,
 * that is, on the NEUTRAL side of the tree.
 */
describe("decodePathSubpaths", () => {
  it("decodes a moveTo/lineTo…/closePath rectangle", () => {
    const packed = [0, 0, 0, 1, 0, 100, 1, 200, 100, 1, 200, 0, 4];
    expect(decodePathSubpaths(packed)).toEqual([
      [
        { x: 0, y: 0 },
        { x: 0, y: 100 },
        { x: 200, y: 100 },
        { x: 200, y: 0 },
        { x: 0, y: 0 },
      ],
    ]);
  });

  it("decodes a simple two-point line", () => {
    expect(decodePathSubpaths([0, 50, 500, 1, 250, 500])).toEqual([
      [
        { x: 50, y: 500 },
        { x: 250, y: 500 },
      ],
    ]);
  });

  it("a closePath on a sub-path reduced to its starting point adds nothing", () => {
    expect(decodePathSubpaths([0, 10, 20, 4])).toEqual([[{ x: 10, y: 20 }]]);
  });

  it("STOPS on an unknown code rather than reading a curve as a line", () => {
    // A straight-line table border is what the detector looks for;
    // a curve is never one. Abandoning THIS path is a documented
    // limit, not a silently wrong answer.
    expect(decodePathSubpaths([0, 0, 0, 99, 1, 2, 3, 4, 5, 6])).toEqual([[{ x: 0, y: 0 }]]);
  });
});

describe("flattenPathSubpaths: the curves of a path cut into chords (14/12/2026, pie charts and point markers)", () => {
  /** A circle of radius `r` around (cx, cy), four curves (§8.5.2.2), closed: `m` + 4 `c` + `h`. */
  const KAPPA = 0.5522847498;
  const circle = (cx: number, cy: number, r: number): number[] => {
    const k = KAPPA * r;
    return [
      [0, cx + r, cy],
      [2, cx + r, cy + k, cx + k, cy + r, cx, cy + r],
      [2, cx - k, cy + r, cx - r, cy + k, cx - r, cy],
      [2, cx - r, cy - k, cx - k, cy - r, cx, cy - r],
      [2, cx + k, cy - r, cx + r, cy - k, cx + r, cy],
      [4],
    ].flat();
  };

  it("🔴 a closed circle of four curves gives one subpath of 34 points, all on the circle", () => {
    // FAILS WITH: flattenPathSubpaths is not a function (no flattening yet: the decoder stops at the first curve).
    const outlines = flattenPathSubpaths(circle(100, 200, 5), 400);
    expect(outlines).toHaveLength(1);
    expect(outlines![0]).toHaveLength(34);
    for (const point of outlines![0]!)
      expect(Math.abs(Math.hypot(point.x - 100, point.y - 200) - 5)).toBeLessThan(0.02);
  });

  it("a path without a curve has no outlines: its subpaths say it all", () => {
    // Failure value: a copy of the rectangle's subpaths.
    expect(flattenPathSubpaths([0, 0, 0, 1, 0, 100, 1, 200, 100, 4], 400)).toBeUndefined();
  });

  it("past the point cap, or on an unknown code, or a curve without a start, no outlines", () => {
    // Failure value: 34 points kept under a cap of 33.
    expect(flattenPathSubpaths(circle(0, 0, 5), 33)).toBeUndefined();
    expect(flattenPathSubpaths([0, 0, 0, 2, 1, 1, 2, 2, 3, 3, 99], 400)).toBeUndefined();
    expect(flattenPathSubpaths([2, 1, 1, 2, 2, 3, 3], 400)).toBeUndefined();
    // A curve cut short (fewer than six coordinates) is no curve.
    expect(flattenPathSubpaths([0, 0, 0, 2, 1, 1, 2], 400)).toBeUndefined();
  });
});

describe("flattenFillOutlines: a fill past the cap at eight chords is cut by its flatness (17/12/2026, outlined labels)", () => {
  /** A row of `count` tiny arcs, each a curve 1 pt across bulging 0.05 pt: the contour of an outlined glyph's edge. */
  const tinyArcs = (count: number): number[] => [
    0,
    0,
    0,
    ...Array.from({ length: count }, (_, i) => [2, i + 0.3, 0.07, i + 0.7, 0.07, i + 1, 0]).flat(),
    4,
  ];

  it("🔴 400 tiny curves: 3 202 points at eight chords, past the cap; one chord each by flatness", () => {
    // 55-PA p11: an axis label drawn as its glyphs' outlines, 316 to 354 curves, 2 590 to 2 883 points at eight chords.
    // FAILS WITH (17/12/2026): flattenFillOutlines is not a function.
    const outlines = flattenFillOutlines(tinyArcs(400), 400);
    expect(outlines?.[0]).toHaveLength(402);
  });

  it("a fill under the cap at eight chords keeps them: nothing changes for it", () => {
    // Failure value: fewer points (the flatness cut used on every fill).
    expect(flattenFillOutlines(tinyArcs(10), 400)?.[0]).toHaveLength(82);
  });

  it("past the outline cap by flatness too, no outlines", () => {
    // Failure value: 1 202 points kept.
    expect(flattenFillOutlines(tinyArcs(1200), 400)).toBeUndefined();
  });
});

describe("HiddenLayerStack", () => {
  const off = () => false;
  const on = () => true;
  it("counts only hidden optional-content sections, nested with plain marked content", () => {
    const s = new HiddenLayerStack();
    expect(s.isHidden).toBe(false);
    s.enter("beginMarkedContent", ["Span"], off);
    expect(s.isHidden).toBe(false);
    s.enter("beginMarkedContentProps", ["OC", "g1"], off);
    expect(s.isHidden).toBe(true);
    s.enter("beginMarkedContent", ["Span"], off);
    s.leave();
    expect(s.isHidden).toBe(true);
    s.leave();
    expect(s.isHidden).toBe(false);
    s.leave();
    expect(s.isHidden).toBe(false);
  });
  it("ignores a surplus EMC, null args, an unreadable group and an absent verdict", () => {
    const s = new HiddenLayerStack();
    s.leave();
    s.enter("beginMarkedContentProps", null, off);
    s.enter("beginMarkedContentProps", ["OC", null], off);
    s.enter("beginMarkedContentProps", ["OC", "g"], undefined);
    s.enter("beginMarkedContentProps", ["OC", "g"], on);
    s.enter("beginMarkedContent", ["OC", "g"], off);
    expect(s.isHidden).toBe(false);
  });
});
