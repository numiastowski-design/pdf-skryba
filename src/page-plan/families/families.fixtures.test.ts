/** Every specimen of every caption family, replayed on its real page: the line the family holds must not land in an
 *  image's cell. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { CAPTION_FAMILIES } from "./index";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** The text of every block that sits in one cell with an image: where a caption goes. */
const textsBesideImages = (blocks: readonly IRBlock[]): string[] => {
  const texts: string[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind !== "table") return;
    for (const row of block.rows)
      for (const cell of row.cells) {
        if (!cell.blocks.some((inner) => inner.kind === "image")) continue;
        for (const inner of cell.blocks)
          if (inner.kind === "paragraph" || inner.kind === "heading")
            texts.push(
              inner.inlines
                .map((inline) => inline.text)
                .join("")
                .trim(),
            );
      }
  });
  return texts;
};

describe("caption families: each specimen still keeps its line out of the image's cell", () => {
  for (const family of CAPTION_FAMILIES) {
    for (const specimen of family.specimens) {
      it(`${family.name}: ${specimen.file} page ${specimen.page} « ${specimen.notCaption} » is no caption`, async () => {
        const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
        // FAILS WITH (14/12/2026, 40-School p1): expected [ 'Purpose' ] to not include 'Purpose' — the logo's cell took
        // the intertitle as its caption.
        expect(textsBesideImages(pages[specimen.page - 1] ?? [])).not.toContain(specimen.notCaption);
      });
    }
  }
});
