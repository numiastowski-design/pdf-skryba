/** Every specimen of every heading family, replayed on its real page: the family must still publish what it was born
 *  for. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "../../extractor/pdf";
import { HEADING_FAMILIES } from "./index";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** A top-level block's kind and its text, white space folded. */
const shown = (block: IRBlock): { kind: string; text: string } => ({
  kind: block.kind,
  text:
    "inlines" in block
      ? block.inlines
          .map((inline) => inline.text)
          .join("")
          .replace(/\s+/gu, " ")
          .trim()
      : "",
});

describe("heading families: each specimen still publishes what its family decides", () => {
  it("🔴 the families hold the three cases of the owner's review of 17/12/2026", () => {
    // FAILS WITH (17/12/2026): Error: Cannot find module './index' — no heading family yet.
    expect(HEADING_FAMILIES.map((family) => family.name)).toEqual([
      "contents entries",
      "subtitle under a title",
      "centred sentence",
    ]);
  });

  for (const family of HEADING_FAMILIES) {
    for (const specimen of family.specimens) {
      it(`${family.name}: ${specimen.file} page ${specimen.page} publishes « ${specimen.text} » as a paragraph`, async () => {
        const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
        const blocks = (pages[specimen.page - 1] ?? []).map(shown);
        const found = blocks.filter((block) => block.text === specimen.text);
        // FAILS WITH (17/12/2026): expected [ 'heading' ] to deeply equal [ 'paragraph' ] — the line came out a heading
        // (51 p1 h2, 30 p1 h2, 31 p2 h1). The expected value differs from the failure value: a heading kind.
        expect(
          found.map((block) => block.kind),
          `blocks: ${JSON.stringify(blocks)}`,
        ).toEqual(["paragraph"]);
        for (const kept of specimen.headingsKept ?? [])
          expect(blocks.find((block) => block.text === kept)?.kind, `blocks: ${JSON.stringify(blocks)}`).toBe(
            "heading",
          );
      });
    }
  }
});
