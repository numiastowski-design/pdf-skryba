/** The owner's review of 17/12/2026, paragraphs: each page read by our reader keeps the verdict given on it (a number
 *  kept with its title, a sub-heading kept off the bullet above, a two-line heading kept whole, an item's wrap kept a
 *  space). Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/pdf");

/** Every block with inlines of one page, as « kind: text », line breaks as `\n`. */
const pageBlocks = async (file: string, page: number, language: string): Promise<string[]> => {
  const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))), language, {
    firstPages: page,
  });
  const texts: string[] = [];
  walkBlocks(pages[page - 1] ?? [], (block) => {
    if ("inlines" in block) texts.push(`${block.kind}: ${block.inlines.map((inline) => inline.text).join("")}`);
  });
  return texts;
};

describe("review of 17/12/2026, paragraphs: the specimen pages keep the owner's verdict", () => {
  it("🔴 49-GrandSoissons p9: « 1.6.3. » and « Achats d’eaux traitées » are one paragraph", async () => {
    // FAILS WITH (17/12/2026): AssertionError: expected false to be true — the number and its title in two columns, cut at a painted cell's edge (`bandedSplit`).
    const blocks = await pageBlocks("49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf", 9, "fr");
    expect(blocks.some((text) => /1\.6\.3\.\s+Achats d’eaux traitées/u.test(text))).toBe(true);
  }, 120_000);

  it("🔴 51-Programme-Terminale-Maths p6: « Contenus » is a paragraph of its own under the bullet", async () => {
    // FAILS WITH (17/12/2026): AssertionError: expected false to be true — « … point de vue algébrique Contenus », the sub-heading glued to the item by a space.
    // Since 18/12/2026 a paragraph, no longer a line break inside the item: it has the rank of « Capacités attendues ».
    const blocks = await pageBlocks("51-Programme-Terminale-Maths-Word2010.pdf", 6, "fr");
    expect(blocks).toContain("paragraph: Nombres complexes : point de vue algébrique");
    expect(blocks.filter((text) => text === "paragraph: Contenus")).toHaveLength(2);
  }, 120_000);

  it("🔴 55-PA p20: the heading « 4.10 Disclosures … Paragraph » / « 8(2)(e) of the Privacy Act » is one block", async () => {
    // FAILS WITH (17/12/2026): AssertionError: expected false to be true — two headings, the second line hanging between the number and its text.
    const blocks = await pageBlocks("55-PA-Annual-Report-2022-Word.pdf", 20, "en");
    expect(blocks.some((text) => /Paragraph\s+8\(2\)\(e\) of the Privacy Act/u.test(text))).toBe(true);
  }, 120_000);

  it("55-PA p16: an item's wrap at the pitch, « obtained in » / « confidence; », stays a space", async () => {
    // Failure value: 'in\nconfidence;' (the margin's room alone read as a sub-heading under the marker line).
    const blocks = await pageBlocks("55-PA-Annual-Report-2022-Word.pdf", 16, "en");
    expect(blocks.some((text) => text.includes("obtained in confidence;"))).toBe(true);
  }, 120_000);
});
