/**
 * `readGlyphs` and text painted UNDER a later OPAQUE PICTURE (`./glyph-covers.ts`): an image XObject with no mask of
 * any kind (`ImageOpacityOf` says so), painted after a glyph over its whole box, under the initial transparency state,
 * hides it, as a solid rectangle does. Specimen: 11-pmogo p1, a Word header « xxxx » painted, then the cover's
 * full-page JPEG over it (16/12/2026). An OCR layer lies under its scan: a page whose every glyph would be hidden that
 * way keeps them all.
 */
import { describe, expect, it } from "vitest";

import { readGlyphs, type NamedOperator } from "./glyph-positions";

const textAt = (x: number, y: number, unicode: string): NamedOperator[] => [
  { operator: "beginText", operands: null },
  { operator: "setFont", operands: ["f1", 10] },
  { operator: "setTextMatrix", operands: { a: 1, b: 0, c: 0, d: 1, e: x, f: y } },
  { operator: "showText", operands: [[{ unicode, width: 500, isSpace: false }]] },
  { operator: "endText", operands: null },
];
const save: NamedOperator = { operator: "save", operands: null };
const restore: NamedOperator = { operator: "restore", operands: null };
/** The 11-pmogo p1 picture: `q 610.5 0 0 789.75 0 2.2501 cm /Image13 Do Q`. */
const picture = (name = "Im1", matrix = { a: 610.5, b: 0, c: 0, d: 789.75, e: 0, f: 2.25 }): NamedOperator[] => [
  save,
  { operator: "transform", operands: matrix },
  { operator: "paintImageXObject", operands: [name, undefined] },
  restore,
];
const visible = (): boolean => true;
/** Only « Im1 » is opaque. */
const opacity = (operands: unknown): boolean => Array.isArray(operands) && operands[0] === "Im1";
/** The hidden reasons of the glyphs of `ops`, in paint order, « - » for a shown glyph. */
const marksOf = (ops: NamedOperator[]): string[] =>
  readGlyphs(ops, visible, undefined, undefined, undefined, opacity).map((glyph) => glyph.hiddenReason ?? "-");

describe("readGlyphs - text under a later opaque picture (ISO 32000-2 §8.2, §11.3.5)", () => {
  it("a glyph wholly under an opaque picture painted AFTER it is covered, the text painted over the picture is not", () => {
    // FAILS WITH (16/12/2026): expected [ '-', '-' ] to deeply equal [ 'cover', '-' ]
    // (11-pmogo p1: « xxxx » published from under the cover's picture).
    expect(marksOf([...textAt(30, 720, "x"), ...picture(), ...textAt(100, 570, "A")])).toEqual(["cover", "-"]);
  });

  it("a picture that may let the text through covers nothing: a mask, a soft mask, or no reader to say so", () => {
    expect(marksOf([...textAt(30, 720, "x"), ...picture("Masked"), ...textAt(100, 570, "A")])).toEqual(["-", "-"]);
    const withoutReader = readGlyphs([...textAt(30, 720, "x"), ...picture(), ...textAt(100, 570, "A")], visible);
    expect(withoutReader.map((glyph) => glyph.hiddenReason ?? "-")).toEqual(["-", "-"]);
  });

  it("a page whose every glyph the pictures would hide keeps them all: an OCR layer under its scan", () => {
    expect(marksOf([...textAt(30, 720, "x"), ...textAt(100, 570, "A"), ...picture()])).toEqual(["-", "-"]);
  });

  it("a glyph partly outside the picture, a turned picture, or a graphics state dictionary in force abstain", () => {
    const small = { a: 30, b: 0, c: 0, d: 30, e: 0, f: 700 };
    expect(marksOf([...textAt(20, 720, "x"), ...picture("Im1", small), ...textAt(100, 570, "A")])).toEqual(["-", "-"]);
    const turned = { a: 0, b: 610, c: -790, d: 0, e: 610, f: 0 };
    expect(marksOf([...textAt(30, 720, "x"), ...picture("Im1", turned), ...textAt(100, 570, "A")])).toEqual(["-", "-"]);
    const gs: NamedOperator = { operator: "setGState", operands: [[["ca", 1]]] };
    const withGs = [...textAt(30, 720, "x"), save, gs, ...picture(), restore, ...textAt(100, 570, "A")];
    expect(marksOf(withGs)).toEqual(["-", "-"]);
  });

  it("a picture painted BEFORE the text is its background", () => {
    expect(marksOf([...picture(), ...textAt(30, 720, "x"), ...textAt(100, 570, "A")])).toEqual(["-", "-"]);
  });
});
