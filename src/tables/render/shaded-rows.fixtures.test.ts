/** A one-column region whose rows are only fills — Word's paragraph shading, one band per line — is read as ONE cell, so
 *  that its paragraphs are decided on their lines, not cut at every band (55-PA p8, review of 17/12/2026). Reads a PDF
 *  with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures/pdf");

const paragraphTexts = (blocks: readonly IRBlock[]): string[] => {
  const texts: string[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph") texts.push(block.inlines.map((inline) => inline.text).join(""));
  });
  return texts;
};

describe("rows drawn by fills alone are no rows", () => {
  it("🔴 55-PA p8: the paragraph « Improving compliance … » is one paragraph, not one per line", async () => {
    // FAILS WITH (17/12/2026): one paragraph per line, « Acts. During fiscal year 2021-2022, CSC ATIP has already secured
    // human and financial resources for » among them (each fill band of Word's shading read as a row).
    const { pages } = await extractPdf(
      new Uint8Array(readFileSync(join(fixtures, "55-PA-Annual-Report-2022-Word.pdf"))),
      "en",
      { firstPages: 8 },
    );
    const texts = paragraphTexts(pages[7] ?? []).map((text) => text.replace(/\s+/gu, " ").trim());
    expect(texts.filter((text) => text.startsWith("Improving compliance with obligations"))).toStrictEqual([
      expect.stringMatching(/obligations under both Acts\. During fiscal year .* under the ATIP legislation\.$/u),
    ]);
    expect(texts.filter((text) => text.startsWith("To provide high quality service standards"))).toStrictEqual([
      expect.stringMatching(/Public Service and ATIP\. To that effect, .* career in ATIP at CSC\.$/u),
    ]);
    expect(texts).toContain("Pillar 1: Our Resources and People");
  }, 60_000);
});
