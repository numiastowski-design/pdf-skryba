/** A call drawn glyph by glyph hangs back whole on its line, with the measures of 49-GrandSoissons-RPQS p9 (18/12/2026):
 *  « Service de » ends at 89.61 pt, « (2) » from 89.64 to 97.20 pt, 3.48 pt higher. */
import { describe, expect, it } from "vitest";

import { PAGE_FLOW_RESEAT, reseatSuperscripts, type ReseatRules } from "./reseat";

type Glyph = { x: number; y: number; width: number; text: string; size: number };
const glyph = (text: string, x: number, y: number, size: number, width: number): Glyph => ({ text, x, y, width, size });
const rules: ReseatRules = { ...PAGE_FLOW_RESEAT, trailingGapEm: 0.3, noteNumberFamilies: false, wholeRunGapEm: 0.1 };
const linesOf = (groups: Glyph[][]): string[] =>
  reseatSuperscripts(groups, (item) => item.size, rules)
    .filter((group) => group.length > 0)
    .map((group) =>
      [...group]
        .sort((a, b) => a.x - b.x)
        .map((item) => item.text)
        .join(""),
    );
const host = [glyph("Service de ", 45.24, 153.08, 9.96, 44.37)];
const call = [
  glyph("(", 89.64, 156.56, 6.48, 2.16),
  glyph("2", 91.8, 156.56, 6.48, 3.24),
  glyph(")", 95.04, 156.56, 6.48, 2.16),
];

describe("a run of glyphs moves whole", () => {
  it("« (2) » goes with its first glyph, its closing parenthesis included", () => {
    // Failure value: [")", "Service de (2"].
    expect(linesOf([call, host])).toEqual(["Service de (2)"]);
  });

  it("a run that opens past the line's reach stays whole where it is", () => {
    const far = call.map((item) => ({ ...item, x: item.x + 4 }));
    expect(linesOf([far, host])).toEqual(["(2)", "Service de "]);
  });

  it("two runs of one raised line are judged apart", () => {
    const value = glyph("7", 140, 156.56, 6.48, 3.24);
    expect(linesOf([[...call, value], host])).toEqual(["7", "Service de (2)"]);
  });
});
