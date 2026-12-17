/** CASE FAMILIES OF THE HEADINGS: named cases, each born from a real page, decided AFTER the size scale made its headings
 *  (`../page-scale.ts`) and over it, on the published blocks of the whole document (the trajectory decided on
 *  13/12/2026: every new case becomes a family; later, their specimens train a small embedded model).
 *  Each family only takes a heading back to a paragraph, its words, marks and alignment kept: none makes a heading.
 *  Decides: which top-level heading blocks of a page a family takes back.
 *  NOT here: the size scale (`../heading-sizes.ts`, `../page-scale.ts`), a heading that reads its page number
 *  (`../page-number-headings.ts`).
 *  Called by: `extractor/pdf.ts`, once, on the laid-out pages. */
import type { IRBlock } from "doc-ir";
import { folded, headingText, type HeadingFamily } from "./facts";
import { CENTRED_SENTENCE } from "./centred-sentence";
import { CONTENTS_ENTRIES } from "./contents-entries";
import { SUBTITLE_UNDER_TITLE } from "./subtitle-under-title";

export const HEADING_FAMILIES: readonly HeadingFamily[] = [CONTENTS_ENTRIES, SUBTITLE_UNDER_TITLE, CENTRED_SENTENCE];

/** The pages, each heading a family takes back published as a paragraph, its inlines and alignment kept. */
export const withHeadingFamilies = (pages: readonly IRBlock[][]): IRBlock[][] => {
  const laterHeadings: Set<string>[] = [];
  let seen = new Set<string>();
  for (let pageIndex = pages.length - 1; pageIndex >= 0; pageIndex--) {
    laterHeadings[pageIndex] = seen;
    seen = new Set(seen);
    for (const block of pages[pageIndex]!) if (block.kind === "heading") seen.add(folded(headingText(block)));
  }
  return pages.map((blocks, pageIndex) => {
    const facts = { pageIndex, blocks, laterHeadings: laterHeadings[pageIndex]! };
    const demoted = new Set(HEADING_FAMILIES.flatMap((family) => [...family.demotes(facts)]));
    if (demoted.size === 0) return blocks;
    return blocks.map((block, index) =>
      block.kind === "heading" && demoted.has(index)
        ? { kind: "paragraph", inlines: block.inlines, ...(block.align !== undefined ? { align: block.align } : {}) }
        : block,
    );
  });
};
