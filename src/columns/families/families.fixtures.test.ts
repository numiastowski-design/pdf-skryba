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
