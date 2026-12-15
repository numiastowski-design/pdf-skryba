/** A cell line wraps onto a line set at most a point smaller or larger (`tables/render/cell-text.ts#nextWordDidNotFit`,
 *  `tables/render/rules.ts#WRAP_SIZE_SPREAD_PT`), never onto one two points apart. Real pages, read by our reader. */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "./pdf";

/** The paragraphs of a page, each its inlines' text joined, in reading order. */
const paragraphsOf = async (file: string, page: number): Promise<string[]> => {
  const { pages } = await extractPdf(new Uint8Array(readFileSync(file)), "en", { firstPages: page });
  const found: string[] = [];
  walkBlocks(pages[page - 1] ?? [], (block) => {
    if (block.kind === "paragraph") found.push(block.inlines.map((inline) => inline.text).join(""));
  });
  return found;
};

describe("a cell's wrap across two font sizes", () => {
  it("10-lpc p24: « copied to » (12 pt) and its address (11 pt) are one sentence", async () => {
    // FAILS WITH (15/12/2026): « , copied to\nlpc@lowpay.gov.uk, as an attachment. », a line break inside the sentence.
    const paragraphs = await paragraphsOf("fixtures/docx-reel/10-lpc-invitation-to-tender-Word.pdf", 24);
    expect(paragraphs.filter((text) => text.includes("as an attachment."))).toEqual([
      expect.stringContaining("copied to lpc@lowpay.gov.uk, as an attachment."),
    ]);
  }, 120_000);

  it("06-sshrcs p45: a 13 pt rate stays apart from the 11 pt list under it", async () => {
    const paragraphs = await paragraphsOf(
      "fixtures/docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      45,
    );
    // Failure value: « 32% acceptance rateb SSHRC invited 50 experts … », the rate glued to the list's first line.
    expect(paragraphs.filter((text) => text.includes("32% acceptance rate"))).toEqual([
      expect.stringContaining("32% acceptance rateb\nSSHRC invited 50 experts\n"),
    ]);
  }, 120_000);
});
