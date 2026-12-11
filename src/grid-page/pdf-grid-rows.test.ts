/** The sections a page's lines fall into on a 5 mm grid (`./pdf-grid-rows.ts`): a trial of 09/12/2026. Synthetic items
 *  only, with the x ranges of a CV page (years at 71, titles at 142, a square of 14.17 pt). */
import { describe, expect, it } from "vitest";

import type { PositionedItem } from "../extractor/pdf-model";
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
      [item(71, 99, "2018", 700), item(142, 254, "Certification SAFe SPC", 700)],
      [item(71, 99, "2017", 688), item(142, 265, "Certification SAFe Agilist", 688)],
    ];
    expect(textsOf(gridSections(rows))).toEqual([
      [["2018"], ["Certification SAFe SPC"]],
      [["2017"], ["Certification SAFe Agilist"]],
    ]);
  });

  it("goes on in the right column above when a lone piece starts on its square", () => {
    const rows = [
      [item(71, 99, "2001", 700), item(142, 454, "Formation développement web", 700)],
      [item(142, 374, "Formation Graphisme Web", 688)],
      [item(71, 120, "LANGUES", 670)],
    ];
    expect(textsOf(gridSections(rows))).toEqual([
      [["2001"], ["Formation développement web", "Formation Graphisme Web"]],
      [["LANGUES"]],
    ]);
  });

  it("keeps lines of one piece together in one section", () => {
    const rows = [[item(71, 300, "Product Owner", 700)], [item(71, 300, "BPI est la Banque", 688)]];
    expect(textsOf(gridSections(rows))).toEqual([[["Product Owner", "BPI est la Banque"]]]);
  });

  it("keeps a list marker with its text, however far apart (a Word list's tab: 25 pt)", () => {
    const bullet = [item(72, 77, "•", 700), item(102, 300, "Use of force", 700)];
    const numbered = [item(72, 81, "1.", 688), item(102, 300, "Introduction", 688)];
    expect(textsOf(gridSections([bullet, numbered]))).toEqual([[["•Use of force", "1.Introduction"]]]);
  });

  it("keeps a bullet of a symbol font, read as one letter (« o »), with its text", () => {
    const line = [item(90, 95, "o"), item(126, 400, "Soft Techniques include holds")];
    expect(textsOf(gridSections([line]))).toEqual([[["oSoft Techniques include holds"]]]);
  });

  it("sets a label beside the line it stands 1.9 pt under, side by side (CV p4 « Mission »)", () => {
    const rows = [
      [item(71.8, 99.6, "Projet", 747.3), item(192.3, 538.3, "Transition des équipes", 747.3)],
      [item(192.3, 538.1, "Accompagnement des équipes.", 709.4)],
      [item(71.8, 103.6, "Mission", 707.5)],
      [item(192.3, 538.2, "en place d’une méthode", 697.8)],
    ];
    expect(textsOf(gridSections(rows))).toEqual([
      [["Projet"], ["Transition des équipes"]],
      [["Mission"], ["Accompagnement des équipes.", "en place d’une méthode"]],
    ]);
  });

  it("keeps two lines apart when they are further apart than that, or when they overlap", () => {
    const above = [item(71.8, 99.6, "Projet", 747.3), item(192.3, 538.3, "Transition", 747.3)];
    const far = [above, [item(192.3, 538.1, "Accompagnement", 709.4)], [item(71.8, 103.6, "Mission", 706.9)]];
    const over = [above, [item(71.8, 300, "Accompagnement", 709.4)], [item(71.8, 103.6, "Mission", 707.5)]];
    expect(textsOf(gridSections(far))).toEqual([[["Projet"], ["Transition", "Accompagnement"]], [["Mission"]]]);
    expect(textsOf(gridSections(over))).toEqual([[["Projet"], ["Transition"]], [["Accompagnement", "Mission"]]]);
  });

  it("measures a row from its first line, not from the item a merge set first", () => {
    // « Mission » joins the line 1.9 pt above it and comes first in the row; a piece 1.7 pt under « Mission » but 3.6 pt
    // under the row's first line is no part of that row.
    const rows = [
      [item(192.3, 538.1, "Accompagnement", 709.4)],
      [item(71.8, 103.6, "Mission", 707.5)],
      [item(545, 560, "x", 705.8)],
    ];
    expect(textsOf(gridSections(rows))).toEqual([[["Mission"], ["Accompagnement"]], [["x"]]]);
  });

  it("passes over an empty line", () => {
    expect(textsOf(gridSections([[], [item(71, 99, "2018", 700)]]))).toEqual([[["2018"]]]);
  });

  it("keeps a line of more than five pieces whole, in the section of one column", () => {
    const line = [0, 1, 2, 3, 4, 5].map((index) => item(71 + index * 60, 90 + index * 60, `c${index}`));
    expect(textsOf(gridSections([line]))).toEqual([[["c0c1c2c3c4c5"]]]);
  });
});
