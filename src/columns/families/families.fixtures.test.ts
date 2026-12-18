/** Every specimen of every column family, replayed on its real page: the family must still publish what it was born for.
 *  Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { COLUMN_FAMILIES } from "./index";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** The text of every paragraph and heading of a page, table cells included, one entry per block. */
const blockTexts = (blocks: readonly IRBlock[]): string[] => {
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

describe("column families: each specimen still publishes what its family decides", () => {
  it("🔴 the families hold the framed side box born on 23-inca page 3 (14/12/2026)", () => {
    // FAILS WITH: Cannot find module './index' — no column family yet.
    expect(COLUMN_FAMILIES.flatMap((family) => family.specimens.map((specimen) => specimen.file))).toContain(
      "docx-heading-reel/23-inca-methodologie-donnees-cancerologie-10.2025-Word.pdf",
    );
  });

  for (const family of COLUMN_FAMILIES) {
    for (const specimen of family.specimens) {
      it(`${family.name}: ${specimen.file} page ${specimen.page} keeps the box whole and the text beside it apart`, async () => {
        const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
        const texts = blockTexts(pages[specimen.page - 1] ?? []);
        // FAILS WITH (14/12/2026): the box's first line « Note : En cas de personnes avec » alone, then « 2. Classes
        // d'âge », then the box's second line: the two lines above the column split were read across the page.
        expect(
          texts.some((text) => text.startsWith(specimen.boxWhole)),
          `blocks of the page: ${JSON.stringify(texts)}`,
        ).toBe(true);
        expect(texts, `blocks of the page: ${JSON.stringify(texts)}`).toContain(specimen.besideAlone);
      });
    }
  }
});

describe("framed side box: published as columns, the box alone framed (the owner, 16/12/2026, after a real page)", () => {
  it("23-inca page 3: two columns, the text beside on the left, the box one framed table on the right", async () => {
    const file = "docx-heading-reel/23-inca-methodologie-donnees-cancerologie-10.2025-Word.pdf";
    const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
    const page = pages[2] ?? [];
    const columns = page.filter((block) => block.kind === "columns");
    const shown = JSON.stringify(page.map((block) => block.kind));
    // FAILS WITH (16/12/2026): AssertionError: page blocks: [...,"table","list",...]: expected [] to have a length of 1
    // but got +0 — the zone came out as one table of two cells, box and text beside in one bordered grid.
    // The second one is the page's foot, its text and its number side by side since 18/12/2026.
    expect(columns, `page blocks: ${shown}`).toHaveLength(2);
    expect(JSON.stringify(columns[1])).toContain("3 / 17");
    const cells = columns[0]!.kind === "columns" ? columns[0]!.cells : [];
    expect(cells).toHaveLength(2);
    expect(blockTexts(cells[0]!)).toContain("2. Classes d’âge");
    const box = cells[1]!;
    expect(box).toHaveLength(1);
    const table = box[0]!;
    expect(table.kind === "table" && table.framed === true && table.rows.length === 1).toBe(true);
    const inBox = table.kind === "table" ? table.rows[0]!.cells : [];
    expect(inBox).toHaveLength(1);
    const boxTexts = blockTexts(inBox[0]!.blocks);
    expect(boxTexts.some((text) => text.startsWith("Note : En cas de personnes"))).toBe(true);
    expect(boxTexts.some((text) => text.startsWith("Une personne qui change d’âge"))).toBe(true);
    // No table holds both the box and the text beside it.
    const tables = page.filter((block) => block.kind === "table");
    for (const other of tables) {
      const texts = blockTexts([other]);
      expect(texts.includes("2. Classes d’âge") && texts.some((text) => text.startsWith("Note :"))).toBe(false);
    }
  });

  it("06-sshrcs page 93 (accepted by the owner, 16/12/2026): the grid framed alone on the left, the quote beside it free", async () => {
    const file = "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf";
    const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
    const columns = (pages[92] ?? []).filter((block) => block.kind === "columns");
    // FAILS WITH (16/12/2026, before the change): AssertionError: expected [] to have a length of 2 but got +0 — each grid and its quote were one
    // table of two cells.
    expect(columns).toHaveLength(2);
    for (const block of columns) {
      const cells = block.kind === "columns" ? block.cells : [];
      expect(cells).toHaveLength(2);
      const grid = cells[0]![0];
      expect(cells[0]).toHaveLength(1);
      expect(grid?.kind === "table" && grid.framed === true).toBe(true);
      expect(blockTexts(cells[0]!)[0]).toBe("Response Options Responses");
      expect(blockTexts(cells[1]!).at(-1)?.endsWith("Observer")).toBe(true);
    }
  });
});
