/** Bulleted lists inside a table cell (`./pdf-cell-lists.ts`). Glyph y is its bottom edge. Positions of 07-moj p20 (Word, 09/12/2026): cell text at
 *  x 151.0, bullets at x 173.7, item text at x 196.4, 12-pt lines 14.3 to 14.9 pt apart, cell from x 148.1 to 555.2. */
import type { Inline, IRBlock } from "doc-ir";
import { describe, expect, it } from "vitest";

import { recomposeCellText } from "./cell-text";
import type { Fragment } from "../../layout";
import { cellTextBlocks } from "./pdf-cell-lists";

const SPAN = { left: 148.1, right: 555.2 };
const LETTER = 6;
const SPACE = 3;

/** The glyphs of one visual line: each piece starts at its own x, one glyph per character. */
const visual = (y: number, ...pieces: [string, number][]): Fragment[] =>
  pieces.flatMap(([text, x]) => {
    let at = x;
    return [...text].map((char) => {
      const width = char === " " ? SPACE : LETTER;
      const glyph = { text: char, x: at, y, width, height: 12 };
      at += width;
      return glyph;
    });
  });
const item = (y: number, text: string, marker = 173.7, textAt = 196.4): Fragment[] =>
  visual(y, ["•", marker], [text, textAt]);

const plain = (paragraph: { text: string }): Inline[] => [{ text: paragraph.text }];
const blocksOf = (glyphs: Fragment[]): IRBlock[] => cellTextBlocks(recomposeCellText(glyphs, SPAN, 12), plain).blocks;
const textOf = (block: IRBlock): string =>
  block.kind === "paragraph" ? block.inlines.map((inline) => inline.text).join("") : `<${block.kind}>`;
const itemsOf = (block: IRBlock | undefined): string[] =>
  block?.kind === "list" ? block.items.map((blocks) => blocks.map(textOf).join("|")) : [];

const intro = visual(222.0, ["organisation and/or business will be:", 151.0]);
const safeOutputs = [
  ...intro,
  ...item(207.4, "Specified in the information"),
  ...item(192.5, "Able to be deduced in the information"),
  ...item(177.6, "Able to be deduced from the information taken together"),
  ...visual(163.3, ["other publicly available information", 196.4]),
  ...visual(143.5, ["And further ensure that:", 151.0]),
  ...item(128.7, "Self-identification is not possible"),
];

describe("cellTextBlocks", () => {
  it("publishes the bulleted lines of a cell as lists, without their bullets, the prose around them as paragraphs", () => {
    // Failure value: one paragraph, the bullets kept as « • » text.
    const blocks = blocksOf(safeOutputs);
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list", "paragraph", "list"]);
    expect(itemsOf(blocks[1])).toEqual([
      "Specified in the information",
      "Able to be deduced in the information",
      "Able to be deduced from the information taken together\nother publicly available information",
    ]);
    expect(textOf(blocks[2]!)).toBe("And further ensure that:");
    expect(itemsOf(blocks[3])).toEqual(["Self-identification is not possible"]);
  });

  it("gives one box per block, the list's from its first item's top to its last item's bottom", () => {
    const { boxes } = cellTextBlocks(recomposeCellText(safeOutputs, SPAN, 12), plain);
    expect(boxes).toHaveLength(4);
    expect(boxes[1]!.top).toBeGreaterThan(boxes[1]!.bottom);
    expect(boxes[1]!.top).toBeCloseTo(207.4 + 12, 0);
    expect(boxes[1]!.bottom).toBeCloseTo(163.3, 0);
  });

  it("keeps a lone bullet glued close to its text as text: no tab, no list", () => {
    // A lone item is a list only set a tab (one font size) from its text, as in the page flow (`lists/bullet-runs.ts`).
    const blocks = blocksOf([...intro, ...item(207.4, "Specified in the information", 173.7, 182.7)]);
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph"]);
    expect(textOf(blocks[0]!)).toContain("• Specified");
  });

  it("publishes a lone bullet set a tab from its text as a one-item list (10-lpc p33, 17/12/2026)", () => {
    // FAILS WITH (17/12/2026): expected [ 'paragraph' ] to deeply equal [ 'paragraph', 'list' ]
    const blocks = blocksOf([...intro, ...item(207.4, "Specified in the information")]);
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list"]);
    expect(itemsOf(blocks[1])).toEqual(["Specified in the information"]);
  });

  it("nests the « o » items set a tab from their text under the bullet item before them (07-moj p12, 17/12/2026)", () => {
    // FAILS WITH (17/12/2026): expected [ 'paragraph' ] to deeply equal [ 'list' ]
    const sub = (y: number, text: string): Fragment[] => visual(y, ["o", 208.0], [text, 230.7]);
    const blocks = blocksOf([
      ...item(207.4, "A is the organisation"),
      ...item(192.5, "B should consider:"),
      ...sub(177.6, "the relevant dataset"),
      ...sub(162.7, "whether there is any linking"),
      ...item(147.8, "C should consider:"),
    ]);
    expect(blocks.map((block) => block.kind)).toEqual(["list"]);
    const list = blocks[0] as Extract<IRBlock, { kind: "list" }>;
    expect(list.items.map((blocks) => blocks.map(textOf))).toEqual([
      ["A is the organisation"],
      ["B should consider:", "<list>"],
      ["C should consider:"],
    ]);
    expect(itemsOf(list.items[1]![1])).toEqual(["the relevant dataset", "whether there is any linking"]);
  });

  it("keeps an « o » set a plain space from its text as text: « o » is a word", () => {
    const blocks = blocksOf([
      ...visual(207.4, ["o", 151.0], ["projeto e", 160.0]),
      ...visual(192.5, ["o", 151.0], ["resto", 160.0]),
    ]);
    expect(blocks.every((block) => block.kind === "paragraph")).toBe(true);
  });

  it("reads two lists of one cell, prose between them, each at its own x (07-moj p15, 17/12/2026)", () => {
    // FAILS WITH (17/12/2026): expected [ 'paragraph' ] to deeply equal [ 'paragraph', 'list', …(2) ]
    const blocks = blocksOf([
      ...intro,
      ...item(207.4, "Internal work"),
      ...item(192.5, "Freely available"),
      ...visual(177.6, ["If you have selected any chargeable outputs:", 151.0]),
      ...item(162.7, "How the data will be used", 177.5, 200.2),
      ...item(147.8, "Is there any intention", 177.5, 200.2),
    ]);
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list", "paragraph", "list"]);
    expect(itemsOf(blocks[3])).toEqual(["How the data will be used", "Is there any intention"]);
  });

  it("publishes numbered items set apart from their text as an ordered list, from their first number (10-lpc p31, 17/12/2026)", () => {
    // FAILS WITH (17/12/2026): expected [ 'paragraph' ] to deeply equal [ 'paragraph', 'list' ]
    const numbered = (y: number, number: string, text: string): Fragment[] => visual(y, [number, 151.0], [text, 169.0]);
    const blocks = blocksOf([
      ...visual(222.0, ["Declarations", 151.0]),
      ...numbered(207.4, "2.", "We have examined the ITT"),
      ...numbered(192.5, "3.", "If this Tender is accepted"),
      ...numbered(177.6, "4.", "We accept the terms"),
    ]);
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list"]);
    const list = blocks[1] as Extract<IRBlock, { kind: "list" }>;
    expect(list.ordered).toBe(true);
    expect(list.start).toBe(2);
    expect(itemsOf(list)).toEqual(["We have examined the ITT", "If this Tender is accepted", "We accept the terms"]);
  });

  it("keeps numbered lines whose numbers do not follow as text", () => {
    const numbered = (y: number, number: string, text: string): Fragment[] => visual(y, [number, 151.0], [text, 169.0]);
    const blocks = blocksOf([...numbered(207.4, "2.", "We have"), ...numbered(192.5, "4.", "If this")]);
    expect(blocks.every((block) => block.kind === "paragraph")).toBe(true);
  });

  it("reads bullets flush with the cell's prose, their wrapped lines back under the bullet (10-lpc p26, 17/12/2026)", () => {
    // FAILS WITH (17/12/2026): expected [ 'paragraph', 'paragraph' ] to deeply equal [ 'paragraph', 'list', 'paragraph' ]
    // Family `../families/flush-cell-bullets.ts`.
    const flush = (y: number, text: string): Fragment[] => visual(y, ["•", 151.0], [text, 160.3]);
    const blocks = blocksOf([
      ...intro,
      ...flush(207.4, "A detailed description of the methods to be used in undertaking the project, indicating"),
      ...visual(192.5, ["the resources that will be utilised; and", 151.0]),
      ...flush(177.6, "Set out how your methods meet the project objectives."),
      ...visual(160.5, [" ", 151.0]),
      ...visual(143.5, ["In detail, please specify the techniques.", 151.0]),
    ]);
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list", "paragraph"]);
    expect(itemsOf(blocks[1])).toHaveLength(2);
  });

  it("abstains on the whole cell when a bullet is glued to its text", () => {
    const glued = visual(177.6, ["•Able to be deduced", 173.7]);
    const blocks = blocksOf([...item(207.4, "Specified"), ...item(192.5, "Able"), ...glued]);
    expect(blocks.every((block) => block.kind === "paragraph")).toBe(true);
  });

  it("abstains when the bullets are not at one x", () => {
    const blocks = blocksOf([...item(207.4, "Specified"), ...item(192.5, "Able", 160, 182.7)]);
    expect(blocks.every((block) => block.kind === "paragraph")).toBe(true);
  });

  it("abstains when an item's wrapped line goes back under its bullet", () => {
    const blocks = blocksOf([
      ...item(207.4, "Specified in the information"),
      ...item(192.5, "Able to be deduced from the information taken together"),
      ...visual(177.9, ["other publicly available information", 173.7]),
    ]);
    expect(blocks.every((block) => block.kind === "paragraph")).toBe(true);
  });

  it("abstains when an item holds a second bullet: bullets laid out side by side", () => {
    const blocks = blocksOf([
      ...item(207.4, "Specified"),
      ...visual(192.5, ["•", 173.7], ["Able", 196.4], ["•", 300], ["Other", 322.7]),
    ]);
    expect(blocks.every((block) => block.kind === "paragraph")).toBe(true);
  });
});

describe("dashed items and painted bullets in a cell (17/12/2026)", () => {
  // 48-Programme p5: dashes at 73.7, a space then the text at 82.2, 11 pt lines 13.8 pt apart.
  const dashed = (y: number, text: string, dash = "-"): Fragment[] => visual(y, [dash, 160], [text, 168.5]);

  it("two dashes at one x, set a space from their words: a list without the dashes", () => {
    // FAILS WITH (17/12/2026): « expected [ 'paragraph' ] to deeply equal [ 'paragraph', 'list' ] », the dashes kept as
    // the lines of one paragraph.
    const blocks = blocksOf([
      ...visual(222, ["Histoire, enjeux et débats", 151]),
      ...dashed(208.2, "Les enjeux du climat."),
      ...dashed(194.4, "Un enjeu mondial."),
    ]);
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list"]);
    expect(itemsOf(blocks[1])).toEqual(["Les enjeux du climat.", "Un enjeu mondial."]);
  });

  it("a lone dash, or a dash before a number: text", () => {
    expect(blocksOf([...visual(222, ["Intro", 151]), ...dashed(208.2, "Les enjeux.")]).map((b) => b.kind)).toEqual([
      "paragraph",
    ]);
    const minus = [...dashed(208.2, "5 points."), ...dashed(194.4, "7 points.")];
    expect(blocksOf(minus).map((block) => block.kind)).toEqual(["paragraph"]);
  });

  it("a line opening on the dash of an item above, at its x, is the next item, never its wrap (48 p10)", () => {
    // FAILS WITH (17/12/2026): « expected [] to have a length of 2 but got +0 », the second line joined to the first as
    // its wrap, leaving one dash: no list.
    const full = "Les enjeux de l'utilisation de l'énergie nucléaire : de la fission à la fusion contrôlée.";
    const blocks = blocksOf([...dashed(208.2, full), ...dashed(194.4, "Les accumulateurs dans la société.")]);
    expect(itemsOf(blocks[0])).toHaveLength(2);
  });

  it("a painted bullet before two lines: a list, nothing removed from the text (dgf p4)", () => {
    // FAILS WITH (17/12/2026): « expected [ 'paragraph' ] to deeply equal [ 'paragraph', 'list' ] ».
    const lines = [
      ...visual(222, ["Une variante compte si :", 151]),
      ...visual(208.2, ["elle existe", 196.4]),
      ...visual(194.4, ["elle n'appartient pas", 196.4]),
    ];
    const painted = (line: { y: number; left: number }): boolean => line.y < 215 && Math.abs(line.left - 196.4) < 1;
    const { blocks } = cellTextBlocks(recomposeCellText(lines, SPAN, 12), plain, painted);
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "list"]);
    expect(itemsOf(blocks[1])).toEqual(["elle existe", "elle n'appartient pas"]);
  });
});

describe("the « o » bullets a cell's list removes", () => {
  const removedOf = (...items: [string, string][]): string[] => {
    const glyphs = items.flatMap(([marker, text], k) => visual(200 - 15 * k, [marker, 173.7], [text, 196.4]));
    return cellTextBlocks(recomposeCellText(glyphs, SPAN, 12), plain).removedMarkers;
  };

  it("declares each « o », a letter of the page, and no « • »", () => {
    // Failure value: [] (a letter check calls each « o » lost).
    expect(removedOf(["o", "Specified here"], ["o", "Deduced there"])).toEqual(["o", "o"]);
    expect(removedOf(["•", "Specified here"], ["•", "Deduced there"])).toEqual([]);
  });

  it("declares nothing when the « o » stays in the text", () => {
    const glyphs = visual(200, ["o senhor", 173.7]);
    expect(cellTextBlocks(recomposeCellText(glyphs, SPAN, 12), plain).removedMarkers).toEqual([]);
  });
});
