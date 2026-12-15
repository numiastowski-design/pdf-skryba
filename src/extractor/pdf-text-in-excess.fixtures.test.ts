/**
 * Text published that the page does not show where we put it (owner's review of the bench, 15/12/2026; « zero invented
 * word » first). Two causes, one specimen each, judged on the PDF page itself:
 *  - 03-toolkit p1: « Letter to Deputy Ministers » is painted in black, then the cover's navy rectangle is filled over it
 *    (`-15 93.687 626.65 261.75 re f*`, no graphics state dictionary in force): no viewer shows it (`./glyph-covers.ts`).
 *  - 06-sshrcs p89: the trend chart's « 0% » axis label is drawn by the chart's picture, and a table region read from the
 *    page's glyphs published it a second time as a paragraph (`figures/pdf-vector-figures.ts#withoutFigureGrids`).
 * This file belongs to the `pdf` batch of `vitest.config.ts`: it reads PDFs with our reader.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "./pdf";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/docx-heading-reel");
const pageOf = async (name: string, page: number): Promise<IRBlock[]> =>
  (await extractPdf(new Uint8Array(readFileSync(join(fixturesDir, name))), "en", { pageLimit: 10_000 })).pages[
    page - 1
  ]!;
const textsOf = (blocks: readonly IRBlock[]): string[] =>
  blocks.flatMap((block) =>
    block.kind === "paragraph" || block.kind === "heading" ? [block.inlines.map((inline) => inline.text).join("")] : [],
  );

describe("text the page does not show is not published", () => {
  it("03-toolkit p1: the heading under the cover's navy fill is not published, the cover's own text is", async () => {
    const texts = textsOf(await pageOf("03-2025-12-08-guide-communications-toolkit-Word.pdf", 1));
    // Failure value: the last paragraph « Letter to Deputy Ministers », painted under the cover (page 2's heading).
    expect(texts.join(" | ")).not.toContain("Letter to Deputy Ministers");
    expect(texts.join(" | ")).toContain("For questions, please contact us:");
    expect(texts.join(" | ")).toContain("November 2025");
  }, 120_000);

  it("06-sshrcs p89: the chart's « 0% » stays in the chart's picture and is not published again below it", async () => {
    const blocks = await pageOf("06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf", 89);
    // Failure value: a paragraph « 0% » between the figure and the running footer.
    expect(textsOf(blocks)).not.toContain("0%");
    const figure = blocks.find((block) => block.kind === "image");
    expect(figure?.kind === "image" ? figure.alt : undefined).toContain("10% 0% Very Likely");
  }, 120_000);

  it("06-sshrcs p134: leaving the charts' grids out keeps the real table once, its prose bands aligned", async () => {
    const blocks = await pageOf("06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf", 134);
    const all = JSON.stringify(blocks);
    // Failure value: 2, the funding table rendered, then its text published again as prose (bands read out of step).
    expect(all.split("Funding Opportunity").length - 1).toBe(1);
    expect(blocks.filter((block) => block.kind === "table")).toHaveLength(1);
  }, 120_000);
});
