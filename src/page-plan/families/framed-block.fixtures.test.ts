/** Every specimen of the family « framed block », replayed on its real page: the blocks the drawn box holds come out in ONE
 *  one-cell table marked `framed`, and nowhere else. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { FRAMED_BLOCK } from "./framed-block";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** The text of every paragraph and heading, table cells and list items included, one entry per block. */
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

describe("framed block: each specimen publishes its box as one framed one-cell table", () => {
  for (const specimen of FRAMED_BLOCK.specimens) {
    it(`${specimen.file} page ${String(specimen.page)}: [« ${specimen.held[0]!} »…] in one framed cell`, async () => {
      const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
      const page = pages[specimen.page - 1] ?? [];
      const framed = page.filter((block) => block.kind === "table" && block.framed === true);
      // FAILS WITH (17/12/2026): AssertionError: page blocks: ["heading","paragraph","paragraph","paragraph","heading",
      // "paragraph","paragraph"]: expected [] to have a length of 1 but got +0 (21 p1), and ["paragraph","heading",
      // "paragraph","paragraph","list","paragraph","list",…] (38 p3) — the box came out as ordinary paragraphs.
      expect(framed, `page blocks: ${JSON.stringify(page.map((block) => block.kind))}`).toHaveLength(1);
      const table = framed[0]!;
      expect(table.kind === "table" ? table.rows.map((row) => row.cells.length) : []).toEqual([1]);
      const inside = blockTexts([table]);
      expect(specimen.held.map((start) => inside.some((text) => text.startsWith(start)))).toEqual(
        specimen.held.map(() => true),
      );
      const outside = blockTexts(page.filter((block) => block !== table));
      for (const start of specimen.held) expect(outside.filter((text) => text.startsWith(start))).toEqual([]);
    });
  }
});

describe("framed block: the box keeps the bold its words carry on the page", () => {
  it("38-SOP p3: « face-to-face appraisals should take place » bold in the framed cell, and nothing else", async () => {
    const { pages } = await extractPdf(
      new Uint8Array(readFileSync(join(fixtures, "pdf/38-SOP-Video-Appraisals-Word365.pdf"))),
    );
    const table = (pages[2] ?? []).find((block) => block.kind === "table" && block.framed === true);
    const bold: string[] = [];
    walkBlocks(table === undefined ? [] : [table], (block) => {
      if (block.kind === "paragraph" || block.kind === "heading")
        for (const inline of block.inlines)
          if (inline.marks?.includes("strong") === true && inline.text.trim().length > 0) bold.push(inline.text.trim());
    });
    // FAILS WITH (17/12/2026): AssertionError: expected [] to deeply equal [ Array(1) ] — the framed cell's words all
    // plain, the bold of the page lost.
    expect(bold).toEqual(["face-to-face appraisals should take place"]);
  });
});
