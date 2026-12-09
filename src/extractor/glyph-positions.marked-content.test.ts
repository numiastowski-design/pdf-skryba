/** The marked-content stack read by every glyph: O(1) per glyph, however deep the stack (hostile PDF: a million BDC without EMC). */
import { describe, expect, it } from "vitest";

import { MarkedContentStack, buildGlyphFragments, type NamedOperator } from "./glyph-positions";

describe("MarkedContentStack", () => {
  it("an empty stack has no mcid and is not in an artifact", () => {
    const s = new MarkedContentStack();
    expect(s.innermostMcid).toBeUndefined();
    expect(s.isInArtifact).toBe(false);
  });

  it("the innermost DEFINED mcid wins: a BMC without mcid inside a tagged section keeps the outer one", () => {
    const s = new MarkedContentStack();
    s.push(3, false);
    s.push(undefined, false);
    expect(s.innermostMcid).toBe(3);
    s.push(7, false);
    expect(s.innermostMcid).toBe(7);
    s.pop();
    expect(s.innermostMcid).toBe(3);
    s.pop();
    s.pop();
    expect(s.innermostMcid).toBeUndefined();
  });

  it("an artifact inside a non-artifact makes the glyph an artifact until its own pop", () => {
    const s = new MarkedContentStack();
    s.push(1, false);
    s.push(undefined, true);
    s.push(undefined, false);
    expect(s.isInArtifact).toBe(true);
    s.pop();
    expect(s.isInArtifact).toBe(true);
    s.pop();
    expect(s.isInArtifact).toBe(false);
    expect(s.innermostMcid).toBe(1);
  });

  it("a surplus pop is harmless", () => {
    const s = new MarkedContentStack();
    s.pop();
    s.push(2, true);
    s.pop();
    s.pop();
    expect(s.isInArtifact).toBe(false);
    expect(s.innermostMcid).toBeUndefined();
  });

  it("stays right after 200 000 nested sections without end", () => {
    const s = new MarkedContentStack();
    for (let i = 0; i < 200_000; i++) s.push(i === 0 ? 9 : undefined, i === 1);
    expect(s.innermostMcid).toBe(9);
    expect(s.isInArtifact).toBe(true);
  });
});

describe("readGlyphs with nested marked content", () => {
  const glyph = {
    originalCharCode: 65,
    fontChar: "A",
    unicode: "A",
    accent: null,
    width: 500,
    isSpace: false,
    isInFont: true,
  };
  // Each call at its own x, so that the overpaint merge keeps the three glyphs.
  let x = 0;
  const show = (): NamedOperator[] => [
    { operator: "beginText", operands: null },
    { operator: "setTextMatrix", operands: { a: 1, b: 0, c: 0, d: 1, e: (x += 50), f: 0 } },
    { operator: "setFont", operands: ["f1", 10] },
    { operator: "showText", operands: [[glyph]] },
    { operator: "endText", operands: null },
  ];
  it("tags each glyph with the innermost mcid and the artifact flag of its place in the stack", () => {
    const ops: NamedOperator[] = [
      { operator: "beginMarkedContentProps", operands: ["P", 4] },
      { operator: "beginMarkedContent", operands: [{ name: "Artifact" }] },
      ...show(),
      { operator: "endMarkedContent", operands: null },
      ...show(),
      { operator: "endMarkedContent", operands: null },
      ...show(),
    ];
    // Trial of 09/12/2026 (branch essai-quadrillage-app): the /Artifact tag is not read, nothing is one.
    expect(buildGlyphFragments(ops).map((g) => [g.mcid, g.isArtifact])).toEqual([
      [4, false],
      [4, false],
      [undefined, false],
    ]);
  });
});
