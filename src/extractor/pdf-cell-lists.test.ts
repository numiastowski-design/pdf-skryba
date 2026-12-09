/** Bulleted lists inside a table cell (`./pdf-cell-lists.ts`). Glyph y is its bottom edge. Positions of 07-moj p20 (Word, 09/12/2026): cell text at
 *  x 151.0, bullets at x 173.7, item text at x 196.4, 12-pt lines 14.3 to 14.9 pt apart, cell from x 148.1 to 555.2. */
import type { Inline, IRBlock } from "doc-ir";
import { describe, expect, it } from "vitest";

import { recomposeCellText } from "../layout/cell-text";
import type { Fragment } from "../layout/geometry";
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

  it("keeps a lone bullet as text: one bulleted line says nothing about the cell's geometry", () => {
    const blocks = blocksOf([...intro, ...item(207.4, "Specified in the information")]);
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph"]);
    expect(textOf(blocks[0]!)).toContain("• Specified");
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
