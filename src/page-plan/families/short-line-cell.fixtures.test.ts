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

/** The address set right on 47-GrandSoissons pages 23, 25 and 27: its lines share one left edge (« à » stands before it),
 *  so the block, and each of its one-line paragraphs, is left. */
const ADDRESS_47 = [
  "à CAISSE DES DEPOTS ET CONSIGNATIONS",
  "DIRECTION REGIONALE HAUTS-DE-FRANCE",
  "60 rue de la Vallée",
  "CS 91142",
  "80011 Amiens cedex 1",
];

/** The alignment of every paragraph of the page whose text is one of `texts`, by text (« left » when it has none). */
const alignmentsOf = (blocks: readonly IRBlock[], texts: readonly string[]): Record<string, string> => {
  const found: Record<string, string> = {};
  walkBlocks(blocks, (block) => {
    if (block.kind !== "paragraph") return;
    const text = block.inlines
      .map((inline) => inline.text)
      .join("")
      .trim();
    if (texts.includes(text)) found[text] = block.align ?? "left";
  });
  return found;
};

describe("family « block of short lines beside another »: a line takes its block's alignment, never its own", () => {
  for (const page of [23, 25, 27]) {
    it(`47-GrandSoissons page ${page}: the right-hand address stays left`, async () => {
      // FAILS WITH (17/12/2026, pages 23, 25, 27): expected { …(5) } to deeply equal { …(5) } — « à CAISSE… »,
      // « DIRECTION… » and « 80011 Amiens cedex 1 » received "center", each line measured alone.
      const { pages } = await extractPdf(
        new Uint8Array(readFileSync(join(fixtures, "pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf"))),
      );
      expect(alignmentsOf(pages[page - 1] ?? [], ADDRESS_47)).toEqual(
        Object.fromEntries(ADDRESS_47.map((line) => [line, "left"])),
      );
    });
  }
});
