/** Every specimen of every grid family (`./index.ts`), replayed on its real page: each paragraph the specimen names is
 *  on the page whole, with no alignment, and the page holds no side-by-side blocks. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { GRID_FAMILIES, GRID_TABLE_FAMILIES } from "./index";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** The page's paragraphs (text with spaces folded, alignment, « left » when none) and how many `columns` blocks it has. */
const readPage = (blocks: readonly IRBlock[]): { paragraphs: string[]; columns: number } => {
  const paragraphs: string[] = [];
  let columns = 0;
  walkBlocks(blocks, (block) => {
    if (block.kind === "columns") columns += 1;
    if (block.kind === "paragraph")
      paragraphs.push(
        `${block.align ?? "left"}: ${block.inlines
          .map((inline) => inline.text)
          .join("")
          .replace(/\s+/gu, " ")
          .trim()}`,
      );
  });
  return { paragraphs, columns };
};

describe("grid families: each specimen keeps the owner's verdict", () => {
  for (const family of GRID_FAMILIES)
    for (const specimen of family.specimens)
      it(`${family.name}: ${specimen.file} page ${String(specimen.page)}`, async () => {
        const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
        const page = readPage(pages[specimen.page - 1] ?? []);
        // FAILS WITH (15/12/2026, before the family): 06-homes p9, five `columns` blocks, « “the Application” » centred
        // in one, « means the registered provider … using » right-aligned, « the Services pursuant to the Application »
        // a paragraph of its own.
        expect(page.paragraphs).toEqual(expect.arrayContaining(specimen.paragraphs.map((text) => `left: ${text}`)));
        expect(page.columns).toBe(0);
      });
});

/** The texts of the paragraphs of some blocks, spaces folded. */
const paragraphTexts = (blocks: readonly IRBlock[]): string[] => {
  const texts: string[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph" || block.kind === "heading")
      texts.push(
        block.inlines
          .map((inline) => inline.text)
          .join("")
          .replace(/\s+/gu, " ")
          .trim(),
      );
  });
  return texts;
};

/** A table as its rows, cells, and the paragraph texts of each cell. */
const tableTexts = (block: IRBlock): string[][][] =>
  block.kind === "table" ? block.rows.map((row) => row.cells.map((cell) => paragraphTexts(cell.blocks))) : [];

describe("grid table families: each specimen publishes its tables, nothing of them outside", () => {
  for (const family of GRID_TABLE_FAMILIES)
    for (const specimen of family.specimens)
      it(`${family.name}: ${specimen.file} page ${String(specimen.page)}`, async () => {
        const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
        const page = pages[specimen.page - 1] ?? [];
        const shown = JSON.stringify(page.map((block) => block.kind));
        // FAILS WITH (16/12/2026, before the family): AssertionError: page blocks: ["paragraph","heading","columns",
        // "columns","paragraph","paragraph","paragraph",...]: expected [] to deeply equal [ [ [ …(2) ], …(1) ], …(2) ]
        // — 08-tbs p5, six `columns` blocks (one per row of a block) and the title lines paragraphs of the page.
        // FAILS WITH (16/12/2026, before the typed lines): AssertionError: page blocks: ["paragraph", … 21 paragraphs]:
        // expected [] to deeply equal [ [ [ …(2) ], …(1) ], …(2) ] — 10-pcoopen p4, the underscores read as text.
        // FAILS WITH (16/12/2026, before a block could open at its lines): AssertionError: page blocks: ["paragraph",
        // "table","paragraph"]: expected [ [ [ [ …(10) ], [ …(3) ] ] ] ] to deeply equal [ [ [ [ …(4) ], [ 'Date' ] ] ],
        // …(2) ] — 19-pmogo p5, the three blocks one table of the rows module.
        expect(page.filter((block) => block.kind === "table").map(tableTexts), `page blocks: ${shown}`).toEqual(
          specimen.tables,
        );
        expect(page.some((block) => block.kind === "columns")).toBe(false);
        const inTables = new Set(specimen.tables.flat(3));
        const outside = paragraphTexts(page.filter((block) => block.kind !== "table"));
        expect(outside.filter((text) => inTables.has(text))).toEqual([]);
      });
});

describe("signature block: 08-tbs page 5 (the owner, 16/12/2026)", () => {
  const file = "docx-heading-reel/08-tbs-open-government-implementation-plan-2015-2016-Word.pdf";

  it("only the furniture and the heading stay outside the tables", async () => {
    const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
    const page = pages[4] ?? [];
    // FAILS WITH (16/12/2026, before the family): the title lines of the three blocks were paragraphs of the page.
    expect(paragraphTexts(page.filter((block) => block.kind !== "table"))).toEqual([
      "UNCLASSIFIED / NON CLASSIFIÉ",
      "2. Approvals",
      "5",
    ]);
  });

  it("the cells keep their marks: the superscript « th », the bold « Date »", async () => {
    const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
    const tables = (pages[4] ?? []).filter((block) => block.kind === "table");
    // FAILS WITH (16/12/2026): AssertionError: expected [] to have a length of 3 — no table on the page.
    expect(tables).toHaveLength(3);
    for (const table of tables) {
      if (table.kind !== "table") continue;
      const dated = table.rows[0]!.cells[1]!.blocks[0]!;
      const date = table.rows[1]!.cells[1]!.blocks[0]!;
      expect(
        dated.kind === "paragraph" &&
          dated.inlines.some((inline) => inline.text === "th" && inline.marks?.some((mark) => mark === "sup")),
      ).toBe(true);
      expect(
        date.kind === "paragraph" && date.inlines.every((inline) => inline.marks?.includes("strong") === true),
      ).toBe(true);
    }
  });
});
