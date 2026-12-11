import { describe, expect, it } from "vitest";

import type { Line } from "../extractor/pdf-model";
import { paragraphsFromLines } from "./pdf-paragraphs";
import { sideBlocksBelowTheirNeighbours } from "./pdf-side-blocks";

/** A line as the paragraph builder reads it; only text, baseline, size and edges matter here. */
const line = (text: string, y: number, fontSize: number, left: number, right: number): Line => ({
  y,
  fontSize,
  text,
  runs: [],
  left,
  right,
  firstWordWidth: 0,
  maxInnerGap: 0,
});

/** The festival cover's title (01/12/2026), in the reader's order (by baseline, top first): the small two-line block
 *  « NEUVIÈME / ÉPISODE » sits left of « DES », inside the big title of mixed sizes. */
const cover = (): Line[] => [
  line("LE", 548.7, 36.4, 77.4, 99.6),
  line("RENDEZ-VOUS", 541.4, 61.4, 105.7, 326.1),
  line("NEUVIÈME", 521.2, 14.02, 120.1, 173.8),
  line("ÉPISODE", 506.6, 14.02, 127.9, 173.8),
  line("DES", 497.1, 36.4, 183.3, 220.2),
  line("ÉCRIVAINS", 489.8, 61.4, 226.3, 394.8),
  line("LES 18, 19 ET 20 JUIN 2021", 442.8, 21.57, 154.3, 319.3),
  line("PALAIS DES CONGRÈS ATLANTIA LA BAULE", 428.8, 14, 154.3, 319.6),
];

const texts = (lines: readonly Line[]): string[] => lines.map((l) => l.text);

describe("sideBlocksBelowTheirNeighbours (01/12/2026)", () => {
  it("🔴 moves a block of one size, set beside a bigger block, below that bigger block — and no further", () => {
    expect(texts(sideBlocksBelowTheirNeighbours(cover()))).toEqual([
      "LE",
      "RENDEZ-VOUS",
      "DES",
      "ÉCRIVAINS",
      "NEUVIÈME",
      "ÉPISODE",
      "LES 18, 19 ET 20 JUIN 2021",
      "PALAIS DES CONGRÈS ATLANTIA LA BAULE",
    ]);
  });

  it("🔴 leaves a heading and its paragraph alone: they are one under the other, never side by side", () => {
    const page = [
      line("Introduction", 700, 20, 72, 200),
      line("Une première ligne de texte courant", 680, 11, 72, 500),
      line("et sa suite sur la ligne d'après.", 666, 11, 72, 400),
    ];
    expect(texts(sideBlocksBelowTheirNeighbours(page))).toEqual(texts(page));
  });

  it("leaves the block where it is when a neighbour on its band is not bigger", () => {
    const page = cover().map((l) => (l.text === "DES" ? { ...l, fontSize: 12 } : l));
    expect(texts(sideBlocksBelowTheirNeighbours(page))).toEqual(texts(page));
  });

  it("leaves a single small line alone: a block is two lines or more", () => {
    const page = cover().filter((l) => l.text !== "ÉPISODE");
    expect(texts(sideBlocksBelowTheirNeighbours(page))).toEqual(texts(page));
  });
});

describe("the side-block rule in the paragraphs (01/12/2026, the owner: not on a page read in columns or as a table)", () => {
  /** The cover's lines with their text runs, as the paragraph builder needs them. */
  const withRuns = (): Line[] => cover().map((l) => ({ ...l, runs: [{ text: l.text, isBold: false }] }));
  const order = (sideBlocks: boolean): string[] =>
    paragraphsFromLines(withRuns(), undefined, undefined, undefined, undefined, sideBlocks).flatMap((block) =>
      "inlines" in block ? [block.inlines.map((inline) => inline.text).join("")] : [],
    );

  it("moves the small block below the title on a page read in one piece", () => {
    const blocks = order(true);
    expect(blocks.indexOf("NEUVIÈME ÉPISODE")).toBeGreaterThan(blocks.indexOf("ÉCRIVAINS"));
  });

  it("🔴 leaves the lines in reading order when the page is read in columns or as a table", () => {
    const blocks = order(false);
    expect(blocks.indexOf("NEUVIÈME ÉPISODE")).toBeLessThan(blocks.indexOf("DES"));
    expect(blocks.indexOf("NEUVIÈME ÉPISODE")).toBeGreaterThan(-1);
  });
});
