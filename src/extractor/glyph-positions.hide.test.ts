/**
 * Characterisation (12/10/2026) of the verdict « this glyph is left out » of `buildGlyphFragments(ops, hide)`: a glyph in a
 * hidden optional-content layer always goes; a mode 3 glyph only when `shouldDropModeHidden`; a visible one never.
 */
import { describe, expect, it } from "vitest";
import { buildGlyphFragments, type NamedOperator } from "./glyph-positions";

const at = (x: number): NamedOperator => ({
  operator: "setTextMatrix",
  operands: { a: 1, b: 0, c: 0, d: 1, e: x, f: 700 },
});
const show = (unicode: string): NamedOperator => ({ operator: "showText", operands: [[{ unicode, width: 500 }]] });

const ops: NamedOperator[] = [
  { operator: "beginText", operands: [] },
  { operator: "setFont", operands: ["F1", 10] },
  at(100),
  show("A"),
  { operator: "setTextRenderingMode", operands: [3] },
  at(200),
  show("B"),
  { operator: "setTextRenderingMode", operands: [0] },
  { operator: "beginMarkedContentProps", operands: ["OC", "layer-1"] },
  at(300),
  show("C"),
  { operator: "endMarkedContent", operands: [] },
  { operator: "endText", operands: [] },
];

const texts = (hide?: { isLayerVisible: (group: unknown) => boolean; shouldDropModeHidden: boolean }): string[] =>
  buildGlyphFragments(ops, hide).map((g) => g.text);

describe("buildGlyphFragments with a hide policy", () => {
  it("without a policy, every glyph is kept", () => {
    expect(texts()).toEqual(["A", "B", "C"]);
  });

  it("drops the hidden layer, and mode 3 only when asked", () => {
    expect(texts({ isLayerVisible: () => false, shouldDropModeHidden: true })).toEqual(["A"]);
    expect(texts({ isLayerVisible: () => false, shouldDropModeHidden: false })).toEqual(["A", "B"]);
  });

  it("keeps the layer's glyph when the layer is shown", () => {
    expect(texts({ isLayerVisible: () => true, shouldDropModeHidden: true })).toEqual(["A", "C"]);
    expect(texts({ isLayerVisible: () => true, shouldDropModeHidden: false })).toEqual(["A", "B", "C"]);
  });
});
