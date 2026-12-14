/** Every specimen of every note-number family, replayed on its real page: the number opens the block of its note.
 *  Reads PDFs with our reader. The condition itself, on facts: `families.test.ts`. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { NOTE_NUMBER_FAMILIES } from "./index";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** The text of every paragraph and heading of a page, one entry per block. */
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

describe("note-number families: each specimen's number opens the block of its note", () => {
  for (const family of NOTE_NUMBER_FAMILIES) {
    for (const specimen of family.specimens) {
      it(`${family.name}: ${specimen.file} page ${String(specimen.page)}, note ${specimen.number}`, async () => {
        const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))), "en", {
          firstPages: specimen.page,
        });
        const texts = blockTexts(pages[specimen.page - 1] ?? []);
        // FAILS WITH (14/12/2026, before the family): « 58 » a block of its own, then « Dans 149 de ces 798
        // incidents… »; on 06-sshrcs p8, « 4 » then « Defined as members from international institutions. ».
        expect(texts, `blocks of the page: ${JSON.stringify(texts)}`).not.toContain(specimen.number);
        const note = texts.find((text) => text.includes(specimen.noteStart));
        expect(note?.startsWith(specimen.number), `the note's block: ${String(note)}`).toBe(true);
      });
    }
  }
});
