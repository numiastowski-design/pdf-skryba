/** The VISIBLE marks of a page (`walkPage(...).visible`): what a reader's eye sees painted, inside its clip, for the page
 *  columns (`columns/page-columns.ts`). Each case has a failure value distinct from the expected one. */
import { PAGE_SIGNAL_RULES } from "./pdf-open";
import { describe, expect, it } from "vitest";

import { walkPage } from "../tables";
import { createDocumentMarkBudget, keepsPageMarks, marksLeft, type VisibleMark } from "./pdf-visible-marks";

type Op = { operator: string; operands: unknown };
const square = (x: number, y: number, w: number, h: number) => [
  [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
    { x, y },
  ],
];
const path = (paint: string | undefined, x: number, y: number, w: number, h: number, clip?: true): Op => ({
  operator: "constructPath",
  operands: {
    paintOperator: 0,
    ...(paint === undefined ? {} : { paint }),
    subpaths: square(x, y, w, h),
    minMax: [x, y, x + w, y + h],
    ...(clip ? { clip } : {}),
  },
});
const fillColour = (hex: string): Op => ({ operator: "setFillRGBColor", operands: [hex] });
const alpha = (key: "ca" | "CA", value: number): Op => ({ operator: "setGState", operands: [[[key, value]]] });
const cm = (a: number, d: number, e: number, f: number): Op => ({
  operator: "transform",
  operands: { a, b: 0, c: 0, d, e, f },
});
const image: Op = { operator: "paintImageXObject", operands: ["img"] };
const save: Op = { operator: "save", operands: null };
const restore: Op = { operator: "restore", operands: null };
const round = (marks: { xMin: number; xMax: number; yMin: number; yMax: number; kind: string }[]) =>
  marks.map((m) => [m.kind, Math.round(m.xMin), Math.round(m.yMin), Math.round(m.xMax), Math.round(m.yMax)]);
const visibleOf = (ops: Op[], isLayerVisible?: (group: unknown) => boolean) =>
  round(walkPage(PAGE_SIGNAL_RULES, ops, 600, 800, isLayerVisible, { collectVisible: true }).visible ?? []);

describe("walkPage: the visible marks of a page (04/12/2026, page columns)", () => {
  it("a coloured fill is one mark, its box", () => {
    expect(visibleOf([fillColour("#ff0000"), path("fill", 10, 20, 100, 50)])).toEqual([["fill", 10, 20, 110, 70]]);
  });

  it("a white fill and a fill at opacity 0 leave nothing visible", () => {
    // Failure value: two fill marks.
    expect(visibleOf([fillColour("#ffffff"), path("fill", 10, 20, 100, 50)])).toEqual([]);
    expect(visibleOf([alpha("ca", 0), path("fill", 10, 20, 100, 50)])).toEqual([]);
  });

  it("a fill over most of the page is the paper, not a mark", () => {
    expect(visibleOf([fillColour("#eeeeee"), path("fill", 0, 0, 600, 800)])).toEqual([]);
  });

  it("a stroked rectangle shows its four sides, never the area it encloses", () => {
    const marks = visibleOf([path("stroke", 10, 20, 100, 50)]);
    // Failure value: one mark 10..110 x 20..70.
    expect(marks).toHaveLength(4);
    expect(
      marks.every(([, x0, y0, x1, y1]) => (x1 as number) - (x0 as number) < 1 || (y1 as number) - (y0 as number) < 1),
    ).toBe(true);
  });

  it("🔴 a stroke keeps its colour and its width through the CTM, black and 1 unit by default (§8.4.1; 06 p63, 15/12/2026)", () => {
    const strokesOf = (ops: Op[]) =>
      (walkPage(PAGE_SIGNAL_RULES, ops, 600, 800, undefined, { collectVisible: true }).visible ?? []).map((mark) => [
        mark.color,
        mark.width,
      ]);
    const line = path("stroke", 10, 20, 100, 0);
    const blue: Op = { operator: "setStrokeRGBColor", operands: ["#4472c4"] };
    const width: Op = { operator: "setLineWidth", operands: [2.25] };
    // Failure value: [undefined, undefined], the line drawn a grey hairline.
    expect(strokesOf([blue, width, cm(2, 2, 0, 0), line])[0]).toEqual(["#4472c4", 4.5]);
    expect(strokesOf([line])[0]).toEqual(["#000000", 1]);
    // A colour in a space we do not convert is said unknown, never the colour of before; a q…Q keeps it inside.
    const unknown: Op = { operator: "setStrokeColourUnknown", operands: null };
    expect(strokesOf([blue, unknown, line])[0]).toEqual([undefined, 1]);
    expect(strokesOf([save, blue, width, restore, line])[0]).toEqual(["#000000", 1]);
  });

  it("an image is cut to its clip: only what shows counts", () => {
    const ops = [path("endPath", 50, 50, 100, 100, true), cm(300, 300, 0, 0), image];
    // Failure value: ["image", 0, 0, 300, 300] (the placement box).
    expect(visibleOf(ops)).toEqual([["image", 50, 50, 150, 150]]);
  });

  it("a path ended by `n` without `W` clips nothing", () => {
    expect(visibleOf([path("endPath", 50, 50, 100, 100), cm(300, 300, 0, 0), image])).toEqual([
      ["image", 0, 0, 300, 300],
    ]);
  });

  it("a clip set inside q…Q does not survive the Q", () => {
    const ops = [save, path("endPath", 50, 50, 10, 10, true), restore, cm(300, 300, 0, 0), image];
    expect(visibleOf(ops)).toEqual([["image", 0, 0, 300, 300]]);
  });

  it("`W f` paints its fill whole, then clips what follows", () => {
    const ops = [path("fill", 0, 0, 100, 100, true), cm(300, 300, 0, 0), image];
    expect(visibleOf(ops)).toEqual([
      ["fill", 0, 0, 100, 100],
      ["image", 0, 0, 100, 100],
    ]);
  });

  it("nothing painted in a switched-off layer is visible", () => {
    const layer: Op = { operator: "beginMarkedContentProps", operands: ["OC", "off"] };
    const emc: Op = { operator: "endMarkedContent", operands: null };
    expect(visibleOf([layer, path("fill", 10, 20, 100, 50), emc], (group) => group !== "off")).toEqual([]);
  });

  it("a stroke at a partial stroke opacity carries it, a fill its fill opacity; at 1, none is written (§11.6.4.4)", () => {
    const opacities = (ops: Op[]) =>
      (walkPage(PAGE_SIGNAL_RULES, ops, 600, 800, undefined, { collectVisible: true }).visible ?? []).map(
        (mark) => mark.opacity,
      );
    // Failure value: [undefined, …], the transparent stroke drawn solid.
    expect(opacities([alpha("CA", 0.5), path("stroke", 10, 20, 100, 50)])).toEqual([0.5, 0.5, 0.5, 0.5]);
    expect(opacities([alpha("ca", 0.25), path("fill", 10, 20, 100, 50)])).toEqual([0.25]);
    expect(opacities([alpha("CA", 0.5), path("fill", 10, 20, 100, 50)])).toEqual([undefined]);
  });

  it("a stroke at stroke opacity 0 stays a mark, at opacity 0: a chart's invisible frame bounds its figure (06 p9)", () => {
    // Until 15/12/2026 `CA` never reached the walk, so such a stroke was a mark like any other; the figure draws none of
    // it (`figures/figure-svg.ts`). Failure value: [], the donut of 06 p9 losing its title and legend.
    const marks = walkPage(PAGE_SIGNAL_RULES, [alpha("CA", 0), path("stroke", 10, 20, 100, 50)], 600, 800, undefined, {
      collectVisible: true,
    }).visible;
    expect(marks?.map((mark) => mark.opacity)).toEqual([0, 0, 0, 0]);
  });

  it("🔴 an opacity out of [0, 1] is clamped into it: below 0 it is 0, past 1 it is full (§11.6.4.4: a number 0.0 to 1.0)", () => {
    const opacities = (ops: Op[]) =>
      (walkPage(PAGE_SIGNAL_RULES, ops, 600, 800, undefined, { collectVisible: true }).visible ?? []).map(
        (mark) => mark.opacity,
      );
    // FAILED WITH (before the fix): [-0.5, -0.5, -0.5, -0.5], an opacity no SVG reader takes, and the stroke not seen
    // as transparent.
    expect(opacities([alpha("CA", -0.5), path("stroke", 10, 20, 100, 50)])).toEqual([0, 0, 0, 0]);
    expect(opacities([alpha("CA", 3), path("stroke", 10, 20, 100, 50)])).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("a mark with non-finite coordinates is dropped", () => {
    const broken: Op = {
      operator: "constructPath",
      operands: {
        paintOperator: 0,
        paint: "fill",
        subpaths: [
          [
            { x: Number.NaN, y: 0 },
            { x: 5, y: 5 },
            { x: 0, y: 5 },
          ],
        ],
      },
    };
    expect(visibleOf([broken])).toEqual([]);
  });
});

describe("walkPage: visible marks after the code review (04/12/2026)", () => {
  it("a fill in a colour we do not convert (a pattern, a separation) is visible", () => {
    const unknown: Op = { operator: "setFillColourUnknown", operands: null };
    // Failure value: [] (the white set before it kept, the pattern judged white).
    expect(visibleOf([fillColour("#ffffff"), unknown, path("fill", 10, 20, 100, 50)])).toEqual([
      ["fill", 10, 20, 110, 70],
    ]);
  });

  it("a shading paints its clip; with no clip it paints the page, the paper", () => {
    const shading: Op = { operator: "paintShading", operands: ["Sh0"] };
    // Failure value: [] (a shading never a mark: a column could cross a gradient banner).
    expect(visibleOf([path("endPath", 0, 600, 600, 80, true), shading])).toEqual([["fill", 0, 600, 600, 680]]);
    expect(visibleOf([shading])).toEqual([]);
  });

  it("the marks are not collected unless asked: production pays nothing for them", () => {
    // Failure value: one fill mark kept for a page nothing reads.
    expect(walkPage(PAGE_SIGNAL_RULES, [path("fill", 10, 20, 100, 50)], 600, 800).visible).toBeUndefined();
  });

  it("past the cap the page's marks are dropped and the page flagged, never a truncated list", () => {
    const many = Array.from({ length: 30_001 }, (_, index) => ({ x: index * 0.01, y: index % 2 }));
    const huge: Op = { operator: "constructPath", operands: { paintOperator: 0, paint: "stroke", subpaths: [many] } };
    const walk = walkPage(PAGE_SIGNAL_RULES, [huge], 600, 800, undefined, { collectVisible: true });
    // Failure value: 30 000 marks kept.
    expect(walk.visible).toBeUndefined();
    expect(walk.visibleOverflow).toBe(true);
  });
});

describe("walkPage: a stroke on its clip's edge (09/12/2026, 06 p100)", () => {
  const lineWidth = (width: number): Op => ({ operator: "setLineWidth", operands: [width] });
  // A Word chart frame: its rectangle's top at y 350.67, the chart's clip stopping at y 350.64. A renderer paints the
  // half of the 0.75-pt line inside the clip; the top side was dropped and the frame read with three sides.
  it("keeps a side lying outside the clip by less than half the line width", () => {
    const marks = visibleOf([
      path("endPath", 100, 100, 400, 250.64, true),
      lineWidth(0.75),
      path("stroke", 141.75, 138.42, 327.35, 212.25),
    ]);
    // Failure value: three sides, the top one missing.
    expect(marks).toHaveLength(4);
    expect(marks).toContainEqual(["stroke", 142, 351, 469, 351]);
  });

  it("a clip that hides everything still hides a thick stroke", () => {
    // Two clips that do not meet leave an empty clip at the corner (300, 300) (`narrowClip`); grown by a 4-pt half width
    // it would show the stroke beside that corner again.
    const marks = visibleOf([
      path("endPath", 0, 0, 100, 100, true),
      path("endPath", 300, 300, 100, 100, true),
      lineWidth(8),
      path("stroke", 300, 290, 50, 50),
    ]);
    expect(marks).toEqual([]);
  });

  it("drops a side lying outside the clip by more than half the line width", () => {
    const marks = visibleOf([
      path("endPath", 100, 100, 400, 250.64, true),
      lineWidth(0.75),
      path("stroke", 141.75, 138.42, 327.35, 213.25),
    ]);
    expect(marks).toHaveLength(3);
  });
});

describe("walkPage: a stroke colour the file does not give (review of 15/12/2026)", () => {
  it("an `RG` with no colour after an unknown space leaves the colour unknown, never the word « undefined »", () => {
    const marks = walkPage(
      PAGE_SIGNAL_RULES,
      [
        { operator: "setStrokeColourUnknown", operands: null },
        { operator: "setStrokeRGBColor", operands: [] },
        path("stroke", 10, 20, 100, 0),
      ],
      600,
      800,
      undefined,
      { collectVisible: true },
    ).visible;
    // Failure value: « undefined », a colour string a figure would draw with.
    expect(marks).toHaveLength(4);
    expect(marks?.every((mark) => mark.color === undefined)).toBe(true);
  });
});

describe("walkPage: what a figure needs to be drawn again (08/12/2026)", () => {
  const marksOf = (ops: Op[]) =>
    walkPage(PAGE_SIGNAL_RULES, ops, 600, 800, undefined, { collectVisible: true }).visible ?? [];

  it("a fill of two rectangles keeps its colour and each rectangle apart", () => {
    const bars: Op = {
      operator: "constructPath",
      operands: {
        paintOperator: 0,
        paint: "fill",
        subpaths: [...square(10, 20, 10, 50), ...square(40, 20, 10, 80)],
        minMax: [10, 20, 50, 100],
      },
    };
    const [mark] = marksOf([fillColour("#336699"), bars]);
    // Failure value: one box 10..50 with no shape (two bars of a chart drawn as one block, 08/12/2026).
    expect(mark?.color).toBe("#336699");
    expect(mark?.shapes?.map((shape) => shape.map((point) => [point.x, point.y]))).toEqual([
      [
        [10, 20],
        [20, 20],
        [20, 70],
        [10, 70],
        [10, 20],
      ],
      [
        [40, 20],
        [50, 20],
        [50, 100],
        [40, 100],
        [40, 20],
      ],
    ]);
  });

  it("a stroked diagonal keeps its two ends, not only its box", () => {
    const diagonal: Op = {
      operator: "constructPath",
      operands: {
        paintOperator: 0,
        paint: "stroke",
        subpaths: [
          [
            { x: 10, y: 100 },
            { x: 60, y: 20 },
          ],
        ],
      },
    };
    // Failure value: no line (a falling curve of a chart drawn rising, as its box gives no direction).
    expect(marksOf([diagonal])[0]?.line).toEqual({ x1: 10, y1: 100, x2: 60, y2: 20 });
  });

  it("a path whose box reaches past its points lost a curve: it says so", () => {
    const disc: Op = {
      operator: "constructPath",
      operands: { paintOperator: 0, paint: "fill", subpaths: [[{ x: 115, y: 700 }]], minMax: [85, 685, 115, 715] },
    };
    // Failure value: a figure redrawn without its disc.
    expect(marksOf([disc])[0]?.isCurved).toBe(true);
    expect(marksOf([path("fill", 10, 20, 100, 50)])[0]?.isCurved).toBeUndefined();
  });

  /** A disc whose curves the reader cut into chords (`pdf-paths-ours.ts`): its outlines, its box by control points. */
  const disc = (paint: string): Op => ({
    operator: "constructPath",
    operands: {
      paintOperator: 0,
      paint,
      subpaths: [
        [
          { x: 115, y: 700 },
          { x: 115, y: 705 },
        ],
      ],
      outlines: [
        Array.from({ length: 17 }, (_, i) => ({ x: 100 + 15 * Math.cos(i / 2.7), y: 700 + 15 * Math.sin(i / 2.7) })),
      ],
      minMax: [85, 684, 115, 716],
    },
  });

  it("🔴 a filled disc keeps its chords as its shape and says it has curves, not that it lost one (14/12/2026)", () => {
    // FAILS WITH: expected true to be undefined (the disc said its curve was lost, so no figure drew it).
    const [mark] = marksOf([disc("fill")]);
    expect(mark?.isCurved).toBeUndefined();
    expect(mark?.hasCurves).toBe(true);
    expect(mark?.shapes?.[0]).toHaveLength(17);
  });

  it("🔴 a fill painted under the even-odd rule says so: a ring keeps its hole (14/12/2026)", () => {
    // FAILS WITH: « expected undefined to be true », the rule was not kept and the ring was drawn as a disc.
    expect(marksOf([path("eoFill", 10, 20, 100, 50)])[0]?.isEvenOdd).toBe(true);
    expect(marksOf([path("fill", 10, 20, 100, 50)])[0]?.isEvenOdd).toBeUndefined();
  });

  it("a stroked disc still says its curve was lost: a stroke draws its straight sides only", () => {
    // Failure value: a stroke without the flag, drawn as a lone point.
    const marks = marksOf([disc("stroke")]);
    expect(marks).toHaveLength(1);
    expect(marks[0]?.isCurved).toBe(true);
  });
});

describe("walkPage: a bound on the fill points one page keeps (review 10/12/2026)", () => {
  it("past MAX_PAGE_SHAPE_POINTS, a fill keeps its box but no shapes, so no figure is drawn from it", async () => {
    const { MAX_PAGE_SHAPE_POINTS } = await import("./pdf-visible-marks");
    // Each square holds 5 points: one fill more than the budget allows.
    const count = Math.floor(MAX_PAGE_SHAPE_POINTS / 5) + 1;
    const ops = [fillColour("#ff0000"), ...Array.from({ length: count }, (_, i) => path("fill", i % 500, 1, 1, 1))];
    const visible = walkPage(PAGE_SIGNAL_RULES, ops, 600, 800, undefined, { collectVisible: true }).visible ?? [];
    // Failure value: every fill keeps its shapes (points without bound).
    expect(visible).toHaveLength(count);
    expect(visible[0]?.shapes).toBeDefined();
    expect(visible[count - 1]?.shapes).toBeUndefined();
  });
});

describe("walkPage: a curved fill past the page's shape points is not transformed (fourth review 14/12/2026)", () => {
  it("🔴 once the budget is spent, a disc's chords are never read: a form drawn many times costs its box only", async () => {
    // FAILS WITH: AssertionError: expected 1700 to be +0 (each disc transformed, then its shapes dropped by `addMarks`).
    const { MAX_PAGE_SHAPE_POINTS } = await import("./pdf-visible-marks");
    const full = Array.from({ length: MAX_PAGE_SHAPE_POINTS / 5 }, (_, i) => path("fill", i % 500, 1, 1, 1));
    let reads = 0;
    const counted = (x: number, y: number) => ({
      get x() {
        reads += 1;
        return x;
      },
      y,
    });
    const disc: Op = {
      operator: "constructPath",
      operands: {
        paintOperator: 0,
        paint: "fill",
        subpaths: [[{ x: 115, y: 700 }]],
        outlines: [
          Array.from({ length: 17 }, (_, i) => counted(100 + 15 * Math.cos(i / 2.7), 700 + 15 * Math.sin(i / 2.7))),
        ],
        minMax: [85, 684, 115, 716],
      },
    };
    const ops = [fillColour("#ff0000"), ...full, ...Array.from({ length: 100 }, () => disc)];
    const visible = walkPage(PAGE_SIGNAL_RULES, ops, 600, 800, undefined, { collectVisible: true }).visible ?? [];
    expect(visible.at(-1)?.shapes).toBeUndefined();
    expect(visible.at(-1)?.hasCurves).toBe(true);
    expect(reads).toBe(0);
  });
});

describe("the mark budgets the collector keeps (11/12/2026: its caps stay its own)", () => {
  const mark: VisibleMark = { kind: "stroke", xMin: 0, xMax: 1, yMin: 0, yMax: 1 };

  it("marksLeft: one past the page cap, less what the page already holds", () => {
    // Failure value: the cap itself (20 000) when nothing is held — the walk would stop one mark early.
    expect(marksLeft([])).toBe(20_001);
    expect(marksLeft([mark, mark])).toBe(19_999);
  });

  it("keepsPageMarks: a page is refused only when it would pass the document's weight, not when it reaches it", () => {
    const budget = createDocumentMarkBudget();
    // Ten pages at both page caps: 10 × (20 000 + 40 000). Failure value: refused at exactly the cap (`>=`).
    expect(keepsPageMarks(budget, Array<VisibleMark>(600_000).fill(mark))).toBe(true);
    expect(keepsPageMarks(budget, undefined)).toBe(true);
    expect(keepsPageMarks(budget, [mark])).toBe(false);
  });
});

describe("walkPage: a pattern fill (15/12/2026, 05-libya's Word shapes)", () => {
  const marksOf = (ops: Op[]) =>
    walkPage(PAGE_SIGNAL_RULES, ops, 600, 800, undefined, { collectVisible: true }).visible ?? [];
  const unknown: Op = { operator: "setFillColourUnknown", operands: null };
  const gradient = {
    from: { x: 0, y: 0 },
    to: { x: 0, y: 10 },
    matrix: { a: 1, b: 0, c: 0, d: 1, e: 5, f: 0 },
    stops: [
      { offset: 0, color: "#e5eeff" },
      { offset: 1, color: "#a3c4ff" },
    ],
  };
  const withGradient: Op = { operator: "setFillGradient", operands: gradient };

  it("an unknown colour is no colour, never the stale one of the graphics state", () => {
    const [mark] = marksOf([fillColour("#000000"), unknown, path("fill", 10, 10, 20, 20)]);
    // Failure value: « #000000 », the black of before the pattern.
    expect(mark?.color).toBeUndefined();
    expect(mark?.gradient).toBeUndefined();
  });

  it("a gradient read is carried by the fill, its matrix mapped from the default space of its stream, not by the CTM", () => {
    const form: Op = { operator: "paintFormXObjectBegin", operands: [[2, 0, 0, 2, 100, 0], null] };
    const formEnd: Op = { operator: "paintFormXObjectEnd", operands: null };
    // In a form drawn at ×2 from x 100: the pattern space hangs from the form's space, whatever `cm` says after it.
    const [mark] = marksOf([form, cm(3, 3, 0, 0), unknown, withGradient, path("fill", 1, 1, 2, 2), formEnd]);
    // Failure value: the pattern's own matrix (e 5), or one through the CTM (a 6).
    expect(mark?.gradient?.matrix).toEqual({ a: 2, b: 0, c: 0, d: 2, e: 110, f: 0 });
    expect(mark?.gradient?.stops).toEqual(gradient.stops);
    expect(mark?.color).toBeUndefined();
  });

  it("a colour set after the gradient ends it", () => {
    const [mark] = marksOf([unknown, withGradient, fillColour("#ff0000"), path("fill", 10, 10, 20, 20)]);
    expect(mark?.gradient).toBeUndefined();
    expect(mark?.color).toBe("#ff0000");
  });
});
