/**
 * Text painted in the colour of the solid rectangle it lies on (`./glyph-grounds.ts`; owner, 18/12/2026, 55-PA p31: the
 * zeros Word writes in black in its blacked-out cells). One glyph « 0 » at (100, 700), 9 pt, 5 pt wide, in a cell of
 * 80 x 20 pt.
 */
import { describe, expect, it } from "vitest";

import { buildGlyphFragments, readGlyphs, type NamedOperator } from "./glyph-positions";
import { MAX_GROUND_PAINTS_PER_PAGE } from "./glyph-grounds";

const op = (operator: string, operands: unknown = null): NamedOperator => ({ operator, operands });
const colour = (hex: string): NamedOperator => op("setFillRGBColor", [hex]);
const rectangle = (x0: number, y0: number, x1: number, y1: number, paint = "eoFill"): NamedOperator =>
  op("constructPath", {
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
  });
const show = (unicode: string, x = 100, y = 700): NamedOperator[] => [
  op("beginText"),
  op("setFont", ["f1", 9]),
  op("setTextMatrix", { a: 1, b: 0, c: 0, d: 1, e: x, f: y }),
  op("showText", [[{ unicode, width: 556, isSpace: false }]]),
  op("endText"),
];
const cell = rectangle(60, 693, 140, 713);
const markOf = (ops: NamedOperator[]): string => readGlyphs([...ops, ...show("0")]).at(-1)!.hiddenReason ?? "-";

describe("readGlyphs - a glyph lost in its ground (ISO 32000-2 §8.2)", () => {
  it("black on the black cell painted before it is not seen, with no hiding policy to ask for it", () => {
    // FAILS WITH: « - », the zero published.
    expect(markOf([cell])).toBe("ground");
  });

  it("white or light text on the black cell is seen, and stays", () => {
    expect(markOf([cell, colour("#ffffff")])).toBe("-");
    expect(markOf([cell, colour("#808080")])).toBe("-");
  });

  it("a colour a few steps away is the same to the eye; a dark grey on black is not called so", () => {
    expect(markOf([cell, colour("#030303")])).toBe("ground");
    expect(markOf([cell, colour("#1a1a1a")])).toBe("-");
  });

  it("the ground must hold the glyph's whole box: a cell stopping through it lets it be seen", () => {
    expect(markOf([rectangle(60, 693, 103, 713)])).toBe("-");
    expect(markOf([rectangle(60, 702, 140, 713)])).toBe("-");
  });

  it("a rectangle of another colour painted since is the new ground", () => {
    expect(markOf([cell, colour("#ffffff"), rectangle(70, 694, 130, 712), colour("#000000")])).toBe("-");
  });

  it("anything else painted on the glyph's box since shows its outline: a part of a fill, a stroke, a picture", () => {
    const part = [cell, colour("#ffffff"), rectangle(98, 701, 103, 704), colour("#000000")];
    expect(markOf(part)).toBe("-");
    expect(markOf([cell, rectangle(60, 702, 140, 702, "stroke")])).toBe("-");
    const picture = [
      op("save"),
      op("transform", { a: 9, b: 0, c: 0, d: 9, e: 98, f: 699 }),
      op("paintImageXObject", ["i"]),
    ];
    expect(markOf([cell, ...picture, op("restore")])).toBe("-");
  });

  it("a letter still shown under it counts as painted (a light shadow set first); beside it, not", () => {
    const shadow = [cell, colour("#ffffff"), ...show("0", 100.5, 699.5), colour("#000000")];
    expect(markOf(shadow)).toBe("-");
    expect(markOf([cell, colour("#ffffff"), ...show("1", 70), colour("#000000")])).toBe("ground");
  });

  it("another rectangle of the same colour, a clip alone or a blacked-out neighbour changes nothing", () => {
    const clip = op("constructPath", { ...(rectangle(60, 693, 140, 713, "endPath").operands as object), clip: true });
    expect(markOf([cell, clip, rectangle(80, 698, 120, 709), ...show("0", 95)])).toBe("ground");
  });

  it("a graphics state dictionary, a stroked text or a colour we do not read abstains", () => {
    expect(markOf([cell, op("setGState", [[["ca", 1]]])])).toBe("-");
    expect(markOf([cell, op("setTextRenderingMode", 2)])).toBe("-");
    expect(markOf([cell, op("setFillColourUnknown")])).toBe("-");
  });

  it("a ground painted under opacity, stroked or curved is no ground", () => {
    expect(markOf([op("save"), op("setGState", [[["ca", 0.5]]]), cell, op("restore")])).toBe("-");
    expect(markOf([rectangle(60, 693, 140, 713, "fillStroke")])).toBe("-");
    const curved = op("constructPath", { ...(cell.operands as object), hasCurve: true });
    expect(markOf([curved])).toBe("-");
  });

  it("a glyph of a Type 3 font may paint its own colours: it stays", () => {
    const glyphs = readGlyphs([cell, ...show("0")], undefined, () => 0.001);
    expect(glyphs[0]!.hiddenReason).toBeUndefined();
  });

  it("the filter drops it beside text that is seen, and keeps it when the page shows nothing else", () => {
    const seen = show("7", 300);
    expect(buildGlyphFragments([cell, ...show("0"), ...seen]).map((glyph) => glyph.text)).toEqual(["7"]);
    expect(buildGlyphFragments([cell, ...show("0")]).map((glyph) => glyph.text)).toEqual(["0"]);
  });

  it("past the cap of paintings a page keeps its text", () => {
    const many = Array.from({ length: MAX_GROUND_PAINTS_PER_PAGE }, () => rectangle(0, 0, 1, 1));
    expect(markOf([...many, cell])).toBe("-");
  });

  it("COST: 10 000 cells and 20 000 glyphs of their colour stay within a second", () => {
    const cells = Array.from({ length: 10_000 }, (_, i) => rectangle(0, i, 500, i + 4));
    const ops = [...cells, ...Array.from({ length: 20_000 }, (_, i) => show("0", 600, i % 700)).flat()];
    const started = performance.now();
    readGlyphs(ops);
    // Failure value: 200 million tests, several seconds, without `MAX_GROUND_TESTS_PER_PAGE`.
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
