/** The sections a page's lines fall into on a 5 mm grid (`./pdf-grid-rows.ts`): a trial of 09/12/2026. Synthetic items
 *  only, with the x ranges of a CV page (years at 71, titles at 142, a square of 14.17 pt). */
import { describe, expect, it } from "vitest";

import type { PositionedItem } from "./pdf-model";
import { gridSections } from "./pdf-grid-rows";

const item = (x: number, x1: number, text: string, y = 0): PositionedItem => ({
  text,
  x,
  y,
  width: x1 - x,
  fontSize: 9,
});
const textsOf = (sections: ReturnType<typeof gridSections>): string[][][] =>
  sections.map((section) => section.map((cell) => cell.map((line) => line.map((piece) => piece.text).join(""))));

describe("gridSections", () => {
  it("keeps a line whose words are less than an empty square apart whole", () => {
    // A bullet and its text: 13 pt of white, squares 6 and 7 — no empty square between them.
    const line = [item(89, 94, "•"), item(94, 97, " "), item(107, 328, "Scrum Master")];
    expect(textsOf(gridSections([line]))).toEqual([[["• Scrum Master"]]]);
  });

  it("puts two pieces an empty square apart side by side, and drops the white between them", () => {
    const line = [item(71, 99, "2018"), item(99, 110, " "), item(142, 254, "Certification SAFe SPC")];
    expect(textsOf(gridSections([line]))).toEqual([[["2018"], ["Certification SAFe SPC"]]]);
  });

  it("gives every row of pieces its own section", () => {
    const rows = [
      [item(71, 99, "2018"), item(142, 254, "Certification SAFe SPC")],
      [item(71, 99, "2017"), item(142, 265, "Certification SAFe Agilist")],
    ];
    expect(textsOf(gridSections(rows))).toEqual([
      [["2018"], ["Certification SAFe SPC"]],
      [["2017"], ["Certification SAFe Agilist"]],
    ]);
  });

  it("goes on in the right column above when a lone piece starts on its square", () => {
    const rows = [
      [item(71, 99, "2001"), item(142, 454, "Formation développement web")],
      [item(142, 374, "Formation Graphisme Web")],
      [item(71, 120, "LANGUES")],
    ];
    expect(textsOf(gridSections(rows))).toEqual([
      [["2001"], ["Formation développement web", "Formation Graphisme Web"]],
      [["LANGUES"]],
    ]);
  });

  it("keeps lines of one piece together in one section", () => {
    const rows = [[item(71, 300, "Product Owner")], [item(71, 300, "BPI est la Banque")]];
    expect(textsOf(gridSections(rows))).toEqual([[["Product Owner", "BPI est la Banque"]]]);
  });

  it("keeps a list marker with its text, however far apart (a Word list's tab: 25 pt)", () => {
    const bullet = [item(72, 77, "•"), item(102, 300, "Use of force")];
    const numbered = [item(72, 81, "1."), item(102, 300, "Introduction")];
    expect(textsOf(gridSections([bullet, numbered]))).toEqual([[["•Use of force", "1.Introduction"]]]);
  });

  it("keeps a bullet of a symbol font, read as one letter (« o »), with its text", () => {
    const line = [item(90, 95, "o"), item(126, 400, "Soft Techniques include holds")];
    expect(textsOf(gridSections([line]))).toEqual([[["oSoft Techniques include holds"]]]);
  });

  it("keeps a line of more than five pieces whole, in the section of one column", () => {
    const line = [0, 1, 2, 3, 4, 5].map((index) => item(71 + index * 60, 90 + index * 60, `c${index}`));
    expect(textsOf(gridSections([line]))).toEqual([[["c0c1c2c3c4c5"]]]);
  });
});
