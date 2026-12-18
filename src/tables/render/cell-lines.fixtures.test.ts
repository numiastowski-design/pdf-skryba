/** The review of 18/12/2026, the lines of a cell: the first dashed item of a cell is an item. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { walkBlocks } from "doc-ir/internal";
import { describe, expect, it } from "vitest";

import { extractPdf } from "../../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

const pageTexts = async (file: string, page: number, language: string): Promise<string[]> => {
  const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))), language, {
    firstPages: page,
  });
  const texts: string[] = [];
  walkBlocks(pages[page - 1] ?? [], (block) => {
    if ("inlines" in block) texts.push(block.inlines.map((inline) => inline.text).join(""));
  });
  return texts;
};

describe("review of 18/12/2026, the lines of a cell", () => {
  it("🔴 48-Programme p12: the first dashed item of the cell leaves the sentence above it", async () => {
    // FAILS WITH: AssertionError: expected false to be true — « … suivantes : - l’intensité totale sortant d’une source… », one run.
    const texts = await pageTexts("pdf/48-Programme-Terminale-Spe-Word2010.pdf", 12, "fr");
    expect(texts.some((text) => text.endsWith("sous les contraintes suivantes :"))).toBe(true);
    expect(texts.some((text) => text.startsWith("l’intensité totale sortant d’une source est limitée"))).toBe(true);
  }, 120_000);
});
