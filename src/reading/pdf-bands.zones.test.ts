/** A page read on DECLARED zones (`readingZones`): the page columns (`columns/page-columns.ts`) say where each column zone
 *  starts and ends; the band reading no longer guesses it (04/12/2026). Geometry of the booklet p13: one line at 278
 *  over the whole page, the left column ending higher than the right one. */
import { describe, expect, it } from "vitest";

import type { PositionedItem } from "../extractor/pdf-model";
import { readingBands, readingZones } from "./pdf-bands";

const item = (text: string, x: number, y: number, width = 180): PositionedItem => ({ text, x, y, width, fontSize: 10 });

/** Left column: a heading, a subtitle, two paragraphs. Right column: a heading lower down, a paragraph, a list, a last
 *  heading and its list, the page number. The left column ends at 600, the right one goes on to 300. */
const booklet = (): PositionedItem[] => [
  item("7.Diversité", 60, 780),
  item("NOUS CÉLÉBRONS", 60, 750),
  item("LA DIVERSITÉ", 60, 738),
  ...[0, 1, 2, 3, 4].map((line) => item(`gauche ${String(line)}`, 60, 700 - line * 12)),
  item("8.Environnement", 290, 540),
  ...[0, 1, 2].map((line) => item(`droite ${String(line)}`, 290, 500 - line * 12)),
  ...[0, 1, 2].map((line) => item(`puce ${String(line)}`, 300, 440 - line * 12)),
  item("Moyens de Communication", 290, 380),
  item("Le chat", 300, 366),
  item("13", 470, 300, 12),
];

const texts = (segments: readonly { lines: PositionedItem[][] }[]): string[][] =>
  segments.map((segment) => segment.lines.flat().map((it) => it.text));

describe("readingZones: the zones come from the page columns, not from the band reading", () => {
  it("each item goes to the cell of its centre over the whole declared zone, read top to bottom", () => {
    const segments = readingZones(booklet(), [{ top: 800, bottom: 290, cuts: [278] }]);
    expect(segments.map((segment) => segment.isColumn)).toEqual([true, true]);
    expect(texts(segments)).toEqual([
      ["7.Diversité", "NOUS CÉLÉBRONS", "LA DIVERSITÉ", "gauche 0", "gauche 1", "gauche 2", "gauche 3", "gauche 4"],
      [
        "8.Environnement",
        "droite 0",
        "droite 1",
        "droite 2",
        "puce 0",
        "puce 1",
        "puce 2",
        "Moyens de Communication",
        "Le chat",
        "13",
      ],
    ]);
  });

  it("what lies outside every zone stays full width, in its place above, between and below", () => {
    const page = [item("Titre", 60, 900, 400), ...booklet(), item("Pied de page", 60, 100, 400)];
    const segments = readingZones(page, [{ top: 800, bottom: 290, cuts: [278] }]);
    expect(segments.map((segment) => segment.isColumn)).toEqual([false, true, true, false]);
    expect(texts(segments)[0]).toEqual(["Titre"]);
    expect(texts(segments)[3]).toEqual(["Pied de page"]);
  });

  it("the band reading alone, on the same cut, does not give these cells (the defect this replaces)", () => {
    // Failure value of the first test, kept as a witness: the guessed zone leaves the right column's foot outside.
    const guessed = texts(readingBands(booklet(), [278]));
    expect(guessed).not.toEqual(texts(readingZones(booklet(), [{ top: 800, bottom: 290, cuts: [278] }])));
  });

  it("two pieces of one word (0.01 font size apart) across a cut: both in the column of the first", () => {
    // An annual report's caption « (en million|s de dollars canadiens) », its second piece's centre right of the cut.
    const page = [
      item("(en", 58, 469, 11),
      item("million", 70, 469, 25),
      item("s de dollars canadiens)", 95.1, 469, 84),
      item("2024", 300, 469, 20),
      item("Total", 58, 440, 25),
      item("48", 300, 440, 10),
    ];
    const segments = readingZones(page, [{ top: 480, bottom: 430, cuts: [127] }]);
    // Failure value: « s de dollars canadiens) » in the second column, beside « 2024 ».
    expect(texts(segments)).toEqual([
      ["(en", "million", "s de dollars canadiens)", "Total"],
      ["2024", "48"],
    ]);
  });

  it("a blank piece between two words that touch it glues nothing: each word stays in its column", () => {
    // A CV's « SOCIETE GENERALE », a space drawn as a piece 292 pt wide, then the dates, all three touching.
    const page = [
      item("SOCIETE GENERALE", 70.9, 281, 89.9),
      item(" ", 160.8, 281, 291.9),
      item("08/2014-07/2015", 452.7, 281, 82.1),
      item("Projet", 72, 260, 30),
      item("Plateforme", 452.7, 260, 50),
    ];
    const segments = readingZones(page, [{ top: 290, bottom: 250, cuts: [300] }]);
    // Failure value: the dates in the first column, after « SOCIETE GENERALE ».
    expect(texts(segments).map((band) => band.filter((text) => text.trim() !== ""))).toEqual([
      ["SOCIETE GENERALE", "Projet"],
      ["08/2014-07/2015", "Plateforme"],
    ]);
  });
});
