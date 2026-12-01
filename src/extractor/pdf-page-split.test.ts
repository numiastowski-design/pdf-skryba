import { describe, expect, it } from "vitest";

import { findPageSplits } from "./pdf-page-split";
import type { PdfTextRun } from "./pdf-source";

/** A text run as the reader builds it; only text, place and size matter here. */
const run = (text: string, x: number, y: number, width: number): PdfTextRun =>
  ({ text, x, y, width, height: 9, fontSize: 9 }) as never;

/** A JUSTIFIED line cut word by word, as a PDF stretches it to the margin: one run per word. */
const justified = (words: readonly string[], left: number, right: number, y: number): PdfTextRun[] => {
  const width = 24;
  const step = (right - left - width) / (words.length - 1);
  return words.map((word, index) => run(word, left + index * step, y, width));
};

/** A column of ten justified lines between `left` and `right`, alternating `words` with a line of one word more: as in
 *  a real column, the word gaps of two lines do not fall one under the other. */
const column = (words: readonly string[], left: number, right: number): PdfTextRun[] =>
  Array.from({ length: 10 }, (_, line) =>
    justified(line % 2 === 0 ? words : [...words, "et"], left, right, 700 - line * 12),
  ).flat();

/** The booklet's page 13, reduced (01/12/2026): a left column of justified prose (60-267), a right column (283-549)
 *  whose justified list leaves aligned word gaps, and lines of that right column that are NOT stretched, in one run. */
const booklet = (): PdfTextRun[] => [
  ...column(["Chez", "nos", "hôtels", "nous", "valorisons"], 60, 267),
  ...Array.from({ length: 6 }, (_, line) =>
    justified(["Parking", "privé", "de", "l'entreprise", "pour"], 283, 549, 600 - line * 12),
  ).flat(),
  run("Nous voulons que vous vous sentiez à l'aise", 283, 680, 266),
  run("dès vos premiers jours : pauses conviviales,", 283, 668, 266),
];

const rounded = (cuts: readonly number[]): number[] => cuts.map((cut) => Math.round(cut));

describe("findPageSplits: vertical lines no text crosses, as many as the page has (01/12/2026)", () => {
  it("🔴 finds the white no line crosses, and not the gaps a justified list happens to align", () => {
    expect(rounded(findPageSplits(booklet()))).toEqual([275]);
  });

  it("🔴 finds THREE lines on a page of four columns, narrow ones included", () => {
    const page = [
      ...column(["trois", "mots", "ici"], 40, 140),
      ...column(["trois", "mots", "ici"], 160, 260),
      ...column(["trois", "mots", "ici"], 280, 380),
      ...column(["trois", "mots", "ici"], 400, 500),
    ];
    expect(rounded(findPageSplits(page))).toEqual([150, 270, 390]);
  });

  it("finds nothing on a page of one column", () => {
    const page = Array.from({ length: 12 }, (_, line) =>
      run("une ligne entière de prose courante", 60, 700 - line * 12, 480),
    );
    expect(findPageSplits(page)).toEqual([]);
  });

  it("cuts a label / value form too: no guard for forms (the owner: « pas grave »)", () => {
    const form = Array.from({ length: 10 }, (_, line) => [
      run("Nom", 60, 700 - line * 12, 40),
      ...justified(
        line % 2 === 0 ? ["une", "valeur", "longue"] : ["une", "valeur", "assez", "longue"],
        283,
        549,
        700 - line * 12,
      ),
    ]).flat();
    expect(findPageSplits(form)).toHaveLength(1);
  });

  it("does not cut where a line crosses the white inside the zone of the columns", () => {
    expect(
      findPageSplits([...booklet(), run("une ligne qui traverse tout le milieu de la page", 60, 650, 489)]),
    ).toEqual([]);
  });

  it("keeps the cut when a full-width title crosses the white ABOVE the columns", () => {
    const page = [...booklet(), run("UN TITRE SUR TOUTE LA LARGEUR DE LA PAGE", 60, 760, 489)];
    expect(rounded(findPageSplits(page))).toEqual([275]);
  });

  it("does not make a column of a margin strip narrower than a column (loose fragments at the page's edge)", () => {
    const strip = Array.from({ length: 8 }, (_, line) => run("nt.", 2, 690 - line * 12, 12));
    expect(rounded(findPageSplits([...strip, ...booklet()]))).toEqual([275]);
  });
});
