/** FAMILY « CONTENTS ENTRIES »: a contents set at a heading size, with no page numbers and no leader dots (51-Programme
 *  p1, 17/12/2026: « Intentions majeures », « Quelques lignes directrices pour l'enseignement », « Organisation du
 *  programme », 14.04 pt over an 11.04 pt body). Its lines stack at one size on one edge, so they form one heading block
 *  (`../pdf-heading-blocks.ts`), published as one big heading. The owner, 17/12/2026: they must be paragraphs.
 *  Condition, two readings that must agree: the block holds two lines or more, and EVERY line is, word for word, the
 *  whole text of a heading of a later page. No threshold.
 *  Measured 17/12/2026 on the 193 PDFs of the fixtures: 17 heading blocks of two lines or more; 2 have a line found
 *  among the later headings, both on 51 p1 with all their lines found (3 of 3); none of the 15 others has a single one.
 *  Not read: a contents of single-line entries (each its own heading block), nor one whose entries differ from their
 *  headings by a number or a page number. The bias, written: a two-line heading whose two lines are each a later
 *  heading would become a paragraph; none seen.
 *  Called by: `./index.ts`. */
import type { HeadingFamily } from "./facts";
import { folded, headingText } from "./facts";

export const CONTENTS_ENTRIES: HeadingFamily = {
  name: "contents entries",
  demotes: ({ blocks, laterHeadings }) => {
    const indexes = new Set<number>();
    blocks.forEach((block, index) => {
      if (block.kind !== "heading") return;
      const lines = headingText(block)
        .split("\n")
        .map(folded)
        .filter((line) => line.length > 0);
      if (lines.length >= 2 && lines.every((line) => laterHeadings.has(line))) indexes.add(index);
    });
    return indexes;
  },
  specimens: [
    {
      file: "pdf/51-Programme-Terminale-Maths-Word2010.pdf",
      page: 1,
      text: "Intentions majeures Quelques lignes directrices pour l’enseignement Organisation du programme",
      headingsKept: ["Préambule", "Programme"],
      date: "2026-12-17",
      why: "the owner, on the published page: contents lines published as big headings must be paragraphs",
    },
    {
      file: "pdf/51-Programme-Terminale-Maths-Word2010.pdf",
      page: 1,
      text: "Nombres complexes Arithmétique Graphes et matrices",
      date: "2026-12-17",
      why: "the same contents, its second group",
    },
  ],
};
