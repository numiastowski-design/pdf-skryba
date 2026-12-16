/** Every specimen of the family « pictogram note », replayed on its real page: the pictogram and its note must still come
 *  out as two columns, never as one table holding both. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { PICTOGRAM_NOTE } from "./pictogram-note";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** The text of every paragraph and heading, table cells included, one entry per block. */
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

describe("pictogram note: each specimen publishes the pictogram and its note as two columns", () => {
  for (const specimen of PICTOGRAM_NOTE.specimens) {
    it(`${specimen.file} page ${specimen.page}: [picture] [« ${specimen.note.slice(0, 30)}… »], no table holding both`, async () => {
      const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
      const page = pages[specimen.page - 1] ?? [];
      const shown = JSON.stringify(page.map((block) => block.kind));
      const columns = page.filter((block) => block.kind === "columns");
      // FAILS WITH (16/12/2026): AssertionError: page blocks: ["paragraph","image","list","table","paragraph",
      // "paragraph"]: expected [] to have a length of 1 but got +0 — the pictogram and its note were one table of two
      // cells, a bordered box around a simple note.
      expect(columns, `page blocks: ${shown}`).toHaveLength(1);
      const cells = columns[0]!.kind === "columns" ? columns[0]!.cells : [];
      expect(cells).toHaveLength(2);
      expect(cells[0]!.map((block) => block.kind)).toEqual(["image"]);
      expect(blockTexts(cells[1]!)).toEqual([specimen.note]);
      for (const table of page.filter((block) => block.kind === "table"))
        expect(blockTexts([table])).not.toContain(specimen.note);
      if (specimen.headingAfter === undefined) return;
      // FAILS WITH (16/12/2026, p42, at the first assertion): AssertionError: page blocks: ["paragraph","image","table",
      // "paragraph",…]: expected [] to have a length of 1 but got +0 — « New in 2023-24 » read as the pictogram's
      // caption, in its cell, so the picture was not alone and the row stayed a table.
      const next = page[page.indexOf(columns[0]!) + 1];
      expect(next?.kind).toBe("heading");
      expect(blockTexts([next!])).toEqual([specimen.headingAfter]);
    });
  }
});
