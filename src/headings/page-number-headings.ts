/** Whether a heading of a page is in fact its page number: the line holds only its page's number, which no section
 *  title does. A page number is often set at the size of the document's sections (55-PA-Annual-Report-2022, 12 pt), and
 *  a page whose body is smaller (9 pt tables) ranks it a heading (`./page-scale.ts`).
 *  NOT here: page furniture (`furniture/`), which keeps a lone page number on purpose (it repeats nowhere exactly);
 *  nor the sizes that make a heading (`./page-scale.ts`).
 *  Called by: `extractor/pdf.ts`, once per page, on the page's blocks. */

import type { IRBlock } from "doc-ir";

/** The text of a heading's inlines, trimmed. */
const textOf = (block: Extract<IRBlock, { kind: "heading" }>): string =>
  block.inlines
    .map((inline) => ("text" in inline ? inline.text : ""))
    .join("")
    .trim();

/**
 * The page's blocks, its heading that reads exactly its page number published as a paragraph instead (12/12/2026).
 * Two readings: digits only, and those of `pageNumber` (the page's place in the document, from 1). Over 133 PDFs, 40
 * headings carry no letter; 12 are their page's number (55 p26 to p36, a pitch deck's slide numbers), none a section.
 * The 28 others stay: a cover's « 2021-2022 », a CV's date ranges, chart labels (« 82% », to the diagram lot).
 * Accepted limit: a printed number that differs from the page's place (front matter in Roman numerals, an offset) is
 * not read.
 */
export const withoutPageNumberHeadings = (blocks: readonly IRBlock[], pageNumber: number): IRBlock[] =>
  blocks.map((block) =>
    block.kind === "heading" && textOf(block) === String(pageNumber)
      ? { kind: "paragraph", inlines: block.inlines }
      : block,
  );
