/** What a heading family reads and how it is written: the facts of one page, the family's shape, and the text and weight
 *  of a heading block. Shared by the families and `./index.ts`; imports nothing of them.
 *  Called by: `./index.ts`, `./contents-entries.ts`, `./subtitle-under-title.ts`, `./centred-sentence.ts`. */
import type { IRBlock } from "doc-ir";

export type HeadingBlock = Extract<IRBlock, { kind: "heading" }>;

/** What a family reads of one page, nothing more. */
export interface HeadingPageFacts {
  /** Counted from 0. */
  readonly pageIndex: number;
  readonly blocks: readonly IRBlock[];
  /** The text of every top-level heading of the LATER pages, white space folded. */
  readonly laterHeadings: ReadonlySet<string>;
}

/** A page where the family was seen: the block of this text must come out a paragraph. */
export interface HeadingFamilySpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The block's text, white space folded. */
  readonly text: string;
  /** Headings of the same page that must stay headings. */
  readonly headingsKept?: readonly string[];
  readonly date: string;
  readonly why: string;
}

export interface HeadingFamily {
  readonly name: string;
  /** The indexes, among the page's top-level blocks, of the headings this family takes back to paragraphs. */
  readonly demotes: (facts: HeadingPageFacts) => ReadonlySet<number>;
  readonly specimens: readonly HeadingFamilySpecimen[];
}

/** A text's white space folded to single spaces, trimmed. */
export const folded = (text: string): string => text.replace(/\s+/gu, " ").trim();

/** The text of a heading, line breaks kept. */
export const headingText = (block: HeadingBlock): string => block.inlines.map((inline) => inline.text).join("");

/** Whether every inked inline of a block carries the bold mark, or none does; `undefined` when it carries no ink. */
export const weightOf = (block: HeadingBlock): "bold" | "regular" | "mixed" | undefined => {
  const inked = block.inlines.filter((inline) => inline.text.trim().length > 0);
  if (inked.length === 0) return undefined;
  const bold = inked.filter((inline) => inline.marks?.includes("strong") === true).length;
  if (bold === inked.length) return "bold";
  return bold === 0 ? "regular" : "mixed";
};
