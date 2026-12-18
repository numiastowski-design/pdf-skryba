/** Every specimen of every family of a line break (`./index.ts`), replayed on its real page: each pattern matches the
 *  whole text of one paragraph or heading of the page. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { BREAK_FAMILIES } from "./index";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** The text of every paragraph and heading of a page, spaces folded. */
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

describe("families of a line break: each specimen's paragraphs are the owner's", () => {
  for (const family of BREAK_FAMILIES)
    for (const specimen of family.specimens)
      it(`${family.name}: ${specimen.file} page ${String(specimen.page)}`, async () => {
        const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))), "en", {
          firstPages: specimen.page,
        });
        const texts = blockTexts(pages[specimen.page - 1] ?? []);
        // FAILS WITH (15/12/2026, before the families): 06-sshrcs p8, « English: speak 99%, … aural 98% French: speak
        // 68.5%, … » and « 21.5% Assistant Professor 10.3% Other » one paragraph each; 01-use-of-force p43, « Figure 1:
        // Report » and « Type Question » two paragraphs; 07-gba-plus p7, « Portal (canada.ca) » a paragraph of its own.
        // FAILS WITH (16/12/2026, 12-orn p102): ^Parent Table: ORN_ROAD_CLASS$ in ["…","Parent Table: ORN_ROAD_CLASS
        // Primary Key(s): EVENT_ID",…]: expected [] to have a length of 1 but got +0.
        // FAILS WITH (17/12/2026, 10-lpc p14, p16, p18, before « numbered clauses »): expected [] to have a length of 1
        // but got +0 — « (b) … information; (c) that fails… » and « …remedy the COI. 4.29 In the event… », one paragraph each.
        // FAILS WITH (18/12/2026, 06-sshrcs p117, before « labelled figures »): expected 'Confirmed committee members: 1,030
        // Co…' to be 'Confirmed committee members: 1,030\nC…' — the three facts, one paragraph.
        for (const pattern of specimen.blocks)
          expect(
            texts.filter((text) => pattern.test(text)),
            `${pattern.source} in ${JSON.stringify(texts)}`,
          ).toHaveLength(1);
      });
});
