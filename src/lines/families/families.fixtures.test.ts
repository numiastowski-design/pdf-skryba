/** The families of the page's lines on their specimens: each fraction stands in its line, and the text a conservation check
 *  reads holds it written the same. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { STACKED_FRACTION } from "./stacked-fraction";

const fixtures = join(import.meta.dirname, "../../../fixtures");
const readings = new Map<string, ReturnType<typeof extractPdf>>();
const read = (file: string): ReturnType<typeof extractPdf> => {
  const known = readings.get(file) ?? extractPdf(new Uint8Array(readFileSync(join(fixtures, file))), "fr");
  readings.set(file, known);
  return known;
};

const blocksOf = async (file: string, page: number): Promise<string[]> => {
  const texts: string[] = [];
  walkBlocks((await read(file)).pages[page - 1] ?? [], (block) => {
    if ("inlines" in block) texts.push(block.inlines.map((inline) => inline.text).join(""));
  });
  return texts;
};

describe("the family « stacked fraction » on its specimens", () => {
  it.each(STACKED_FRACTION.specimens)(
    "🔴 $file p$page: « $written »",
    async ({ file, page, written }) => {
      // FAILS WITH (18/12/2026): AssertionError: expected [] to have a length of 1 but got +0 — its pieces are lines of their own.
      expect((await blocksOf(file, page)).filter((text) => text.includes(written))).toHaveLength(1);
    },
    120_000,
  );

  it("🔴 p7 keeps no stray « 2 2i » line, p8 no « c − a » nor « 5 » of its own", async () => {
    // FAILS WITH (18/12/2026): AssertionError: expected [ …(32) ] to not include '2 2i'.
    const file = STACKED_FRACTION.specimens[0]!.file;
    expect(await blocksOf(file, 7)).not.toContain("2 2i");
    const page8 = await blocksOf(file, 8);
    for (const stray of ["c − a", "b − a", "2π", "5"]) expect(page8).not.toContain(stray);
  }, 120_000);

  it("🔴 the conservation source reads the fraction as it is published: no word lost, glued or invented", async () => {
    // FAILS WITH (18/12/2026): AssertionError: expected '© Ministère de l'Éducation nationale…' to contain '(c − a)/(b − a)'.
    const { textSource, pages } = await read(STACKED_FRACTION.specimens[0]!.file);
    const text = textSource.runs[7]!.map((run) => run.text).join("");
    expect(text).toContain("(c − a)/(b − a)");
    expect(text).toContain("2π/5");
    // Every letter and digit of the page, as many times on both sides.
    const letters = (value: string): string => [...value.replace(/[^\p{L}\p{N}]/gu, "")].sort().join("");
    const published: string[] = [];
    walkBlocks(pages[7]!, (block) => {
      if ("inlines" in block) published.push(block.inlines.map((inline) => inline.text).join(""));
    });
    expect(letters(published.join(""))).toBe(letters(textSource.runs[7]!.map((run) => run.text).join("")));
  }, 120_000);
});
