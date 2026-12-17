/** Every specimen of the family « block of short lines beside another », replayed on its real page: each line it names
 *  is a paragraph of its own (`./short-line-cell.ts`). Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { SHORT_LINE_CELL_SPECIMENS } from "./short-line-cell";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** The text of every paragraph of the page, cells and columns included. */
const paragraphTexts = (blocks: readonly IRBlock[]): string[] => {
  const texts: string[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph")
      texts.push(
        block.inlines
          .map((inline) => inline.text)
          .join("")
          .trim(),
      );
  });
  return texts;
};

describe("family « block of short lines beside another »: each specimen keeps one paragraph per line", () => {
  for (const specimen of SHORT_LINE_CELL_SPECIMENS) {
    it(`${specimen.file} page ${specimen.page}`, async () => {
      // FAILS WITH (17/12/2026, 47 p23): expected [ …(20) ] to include 'à CAISSE DES DEPOTS ET CONSIGNATIONS' — the
      // right-hand address joined into one paragraph.
      const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
      const texts = paragraphTexts(pages[specimen.page - 1] ?? []);
      for (const line of specimen.lines) expect(texts).toContain(line);
    });
  }
});
