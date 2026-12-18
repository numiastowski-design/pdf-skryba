/** Every specimen of every note-number family, replayed on its real page: the number opens the block of its note.
 *  Each trailing-call specimen's call closes the words it follows, in their block, as a `sup`.
 *  Reads PDFs with our reader. The condition itself, on facts: `families.test.ts`. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { NOTE_NUMBER_FAMILIES, TRAILING_CALL_FAMILIES } from "./index";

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
        // (18/12/2026, before theirs): « (1) », « (2) », « * » (49-GrandSoissons p11, p4) and « 1 » (40-School p1), each
        // the block right before its note. Not « nowhere on the page »: page 1 also ends on its page number, « 1 ».
        const at = texts.findIndex((text) => text.includes(specimen.noteStart));
        expect(texts[at - 1], `blocks of the page: ${JSON.stringify(texts)}`).not.toBe(specimen.number);
        const note = texts[at];
        expect(note?.startsWith(specimen.number), `the note's block: ${String(note)}`).toBe(true);
      });
    }
  }
});

/** Each paragraph and heading of a page as its inlines: text, and whether it is a `sup`. */
const blockInlines = (blocks: readonly IRBlock[]): { text: string; sup: boolean }[][] => {
  const found: { text: string; sup: boolean }[][] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph" || block.kind === "heading")
      found.push(block.inlines.map((inline) => ({ text: inline.text, sup: inline.marks?.includes("sup") === true })));
  });
  return found;
};

describe("trailing-call families: each specimen's call closes its words, raised, in their block", () => {
  for (const family of TRAILING_CALL_FAMILIES) {
    for (const specimen of family.specimens) {
      it(`${family.name}: ${specimen.file} page ${String(specimen.page)}, call ${specimen.call}`, async () => {
        const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))), "en", {
          firstPages: specimen.page,
        });
        const blocks = blockInlines(pages[specimen.page - 1] ?? []);
        const texts = blocks.map((inlines) =>
          inlines
            .map((inline) => inline.text)
            .join("")
            .replace(/\s+/gu, " ")
            .trim(),
        );
        // FAILS WITH (15/12/2026, before the family): 08-tbs p6, « 5 » a block of its own before « The Secretariat is
        // located … 1,756 employees. GCDocs… »; 06-sshrcs p8, « 9 » before « 1.7% Other », « 12 » before
        // « Institutional representation ».
        expect(texts, `blocks of the page: ${JSON.stringify(texts)}`).not.toContain(specimen.call);
        const host = blocks.find((_, index) => texts[index]!.includes(`${specimen.after}${specimen.call}`));
        expect(host, `no block reads « ${specimen.after}${specimen.call} »`).toBeDefined();
        expect(host!.some((inline) => inline.sup && inline.text.trim() === specimen.call)).toBe(true);
      });
    }
  }
});
