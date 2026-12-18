/**
 * `readGlyphs` and text painted UNDER a later opaque fill (`./glyph-covers.ts`): a glyph wholly inside a solid rectangle
 * filled after it, opaque under the initial transparency state, is marked `"cover"`; every doubt keeps it.
 * One glyph « a » at (100, 700), 10 pt, 5 pt wide.
 */
import { describe, expect, it } from "vitest";

import { readGlyphs, type NamedOperator } from "./glyph-positions";
import { MAX_COVER_RECTANGLES_PER_PAGE, coveredGlyphs, createCoverList, type CoverableGlyph } from "./glyph-covers";

const header: NamedOperator[] = [
  { operator: "beginText", operands: null },
  { operator: "setFont", operands: ["f1", 10] },
  { operator: "setTextMatrix", operands: { a: 1, b: 0, c: 0, d: 1, e: 100, f: 700 } },
  { operator: "showText", operands: [[{ unicode: "a", width: 500, isSpace: false }]] },
  { operator: "endText", operands: null },
];
const rectangle = (x0: number, y0: number, x1: number, y1: number, paint = "eoFill"): NamedOperator => ({
  operator: "constructPath",
  operands: {
    paint,
    minMax: [x0, y0, x1, y1],
    subpaths: [
      [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
        { x: x0, y: y0 },
      ],
    ],
  },
});
/** The 03-toolkit p1 cover: `0.0784 0.157 0.243 rg -15 93.687 626.65 261.75 re f*`, here over the glyph. */
const navy: NamedOperator = { operator: "setFillRGBColor", operands: ["#141f3e"] };
const cover = rectangle(-15, 600, 611, 860);
const visible = (): boolean => true;
const markOf = (ops: NamedOperator[], layer: ((group: unknown) => boolean) | undefined = visible): string =>
  readGlyphs([...header, ...ops], layer)[0]?.hiddenReason ?? "-";

describe("readGlyphs - text under a later opaque fill (ISO 32000-2 §8.2, §11.3.5)", () => {
  it("a glyph wholly under a solid rectangle filled AFTER it is covered", () => {
    // Failure value: « - », the 03-toolkit p1 « Letter to Deputy Ministers » published from under the cover.
    expect(markOf([navy, cover])).toBe("cover");
  });

  it("a white rectangle covers too: opaque white hides what is under it", () => {
    expect(markOf([{ operator: "setFillRGBColor", operands: ["#ffffff"] }, cover])).toBe("cover");
  });

  it("a fill painted BEFORE the text is its background, not its cover", () => {
    // White text: in the ground's own colour it would be lost in it (`./glyph-grounds.ts`).
    const white: NamedOperator = { operator: "setFillRGBColor", operands: ["#ffffff"] };
    const ops = readGlyphs([header[0]!, header[1]!, navy, cover, white, ...header.slice(2)], visible);
    expect(ops[0]?.hiddenReason).toBeUndefined();
  });

  it("a rectangle that leaves part of the glyph's box out covers nothing (its descender is kept in the box)", () => {
    expect(markOf([navy, rectangle(-15, 699, 611, 860)])).toBe("-");
    expect(markOf([navy, rectangle(102, 600, 611, 860)])).toBe("-");
  });

  it("any graphics state dictionary in force abstains: its blend mode or soft mask may let the text through", () => {
    const gs: NamedOperator = { operator: "setGState", operands: [[["ca", 1]]] };
    expect(markOf([gs, navy, cover])).toBe("-");
    // Restored by `Q`, the initial state is opaque again.
    const scoped = [{ operator: "save", operands: null }, gs, { operator: "restore", operands: null }, navy, cover];
    expect(markOf(scoped)).toBe("cover");
  });

  it("only a solid rectangle: a path with a curve, two subpaths, a stroke or an image abstains", () => {
    const curved = { ...rectangle(-15, 600, 611, 860), operands: { ...(cover.operands as object), outlines: [[]] } };
    expect(markOf([navy, curved])).toBe("-");
    const twice = rectangle(-15, 600, 611, 860);
    const subpaths = (twice.operands as { subpaths: unknown[] }).subpaths;
    const ring = { ...twice, operands: { ...(twice.operands as object), subpaths: [...subpaths, ...subpaths] } };
    expect(markOf([navy, ring])).toBe("-");
    expect(markOf([navy, rectangle(-15, 600, 611, 860, "stroke")])).toBe("-");
    expect(markOf([{ operator: "paintImageXObject", operands: ["img"] }])).toBe("-");
  });

  it("a colour we do not read, a fill under opacity or a fill in a hidden layer covers nothing", () => {
    expect(markOf([{ operator: "setFillColourUnknown", operands: null }, cover])).toBe("-");
    const hiddenLayer: NamedOperator[] = [
      { operator: "beginMarkedContentProps", operands: ["OC", "off"] },
      navy,
      cover,
      { operator: "endMarkedContent", operands: null },
    ];
    expect(markOf(hiddenLayer, (group) => group !== "off")).toBe("-");
  });

  it("the clip in force cuts the rectangle: a cover clipped away from the glyph covers nothing", () => {
    const clip: NamedOperator = {
      operator: "constructPath",
      operands: { ...(rectangle(0, 0, 50, 50, "endPath").operands as object), clip: true },
    };
    expect(markOf([clip, navy, cover])).toBe("-");
  });

  it("without a verdict nothing is flagged", () => {
    expect(readGlyphs([...header, navy, cover])[0]?.hiddenReason).toBeUndefined();
  });

  it("past the cap of rectangles a page keeps its text (bias « we publish »)", () => {
    const many = Array.from({ length: MAX_COVER_RECTANGLES_PER_PAGE }, () => rectangle(0, 0, 1, 1));
    expect(markOf([navy, ...many, cover])).toBe("-");
  });
});

describe("readGlyphs - a fill under a clipping text is no cover (ISO 32000-1 §9.3.6, Table 106)", () => {
  const save: NamedOperator = { operator: "save", operands: null };
  const restore: NamedOperator = { operator: "restore", operands: null };
  const clipText = (mode: number): NamedOperator[] => [
    { operator: "beginText", operands: null },
    { operator: "setTextRenderingMode", operands: mode },
    { operator: "setFont", operands: ["f1", 10] },
    { operator: "setTextMatrix", operands: { a: 1, b: 0, c: 0, d: 1, e: 100, f: 700 } },
    { operator: "showText", operands: [[{ unicode: "a", width: 500, isSpace: false }]] },
    { operator: "endText", operands: null },
  ];
  const red: NamedOperator = { operator: "setFillRGBColor", operands: ["#ff0000"] };
  const page = rectangle(0, 0, 612, 792, "fill");

  it("`q BT 7 Tr (a) Tj ET 1 0 0 rg 0 0 612 792 re f Q`: the fill paints THROUGH the letter, it does not cover it", () => {
    // Failure value: « cover », the clip text hidden by the very fill it reveals.
    for (const mode of [4, 5, 6, 7]) {
      const glyphs = readGlyphs([save, ...clipText(mode), red, page, restore], visible);
      expect(glyphs[0]?.hiddenReason, `mode ${String(mode)}`).toBeUndefined();
    }
  });

  it("an earlier glyph under a fill clipped by a text is not covered: only the letters' outline is painted", () => {
    expect(markOf([save, ...clipText(7), red, page, restore])).toBe("-");
  });

  it("once the `Q` has closed the text clip, a later opaque rectangle covers again", () => {
    expect(markOf([save, ...clipText(7), red, page, restore, navy, cover])).toBe("cover");
  });

  it("a clip that is not a rectangle abstains: its bounding box would hide a glyph its round shape lets through", () => {
    const round: NamedOperator = {
      operator: "constructPath",
      operands: {
        paint: "endPath",
        clip: true,
        minMax: [0, 0, 612, 792],
        subpaths: [
          [
            { x: 0, y: 396 },
            { x: 306, y: 0 },
            { x: 612, y: 396 },
            { x: 306, y: 792 },
            { x: 0, y: 396 },
          ],
        ],
      },
    };
    expect(markOf([round, navy, cover])).toBe("-");
    // A rectangular clip still lets the cover work.
    const box: NamedOperator = {
      operator: "constructPath",
      operands: { ...(rectangle(0, 0, 612, 792, "endPath").operands as object), clip: true },
    };
    expect(markOf([box, navy, cover])).toBe("cover");
  });
});

describe("coveredGlyphs - cost bounded whatever is already covered", () => {
  it("one cover over 100 000 glyphs then 4 999 more covers: under 1 s (23.8 s before)", () => {
    const glyphs: CoverableGlyph[] = Array.from({ length: 100_000 }, (_, index) => ({
      x: index % 600,
      y: 700,
      width: 0.5,
      matrix: { a: 10, b: 0, c: 0, d: 10, e: 0, f: 0 },
    }));
    const whole = { xMin: -100, xMax: 1000, yMin: 0, yMax: 1000 };
    const list = createCoverList();
    for (let index = 0; index < MAX_COVER_RECTANGLES_PER_PAGE; index += 1)
      list.covers.push({ box: whole, glyphsBefore: glyphs.length });
    const t = performance.now();
    const covered = coveredGlyphs(glyphs, list);
    expect(performance.now() - t).toBeLessThan(1000);
    expect(covered.size).toBe(glyphs.length);
  }, 120_000);
});
