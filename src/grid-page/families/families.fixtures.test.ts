/** Every specimen of every grid family (`./index.ts`), replayed on its real page: each paragraph the specimen names is
 *  on the page whole, with no alignment, and the page holds no side-by-side blocks. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { GRID_FAMILIES } from "./index";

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
