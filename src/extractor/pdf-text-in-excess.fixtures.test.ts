/**
 * Text published that the page does not show where we put it (owner's review of the bench, 15/12/2026; « zero invented
 * word » first), judged on the PDF page itself:
 *  - 03-toolkit p1: « Letter to Deputy Ministers » is painted in black, then the cover's navy rectangle is filled over it
 *    (`-15 93.687 626.65 261.75 re f*`, no graphics state dictionary in force): no viewer shows it (`./glyph-covers.ts`).
 *  - 11-pmogo p1: a Word header « xxxx » painted, then the cover's opaque full-page JPEG over it (16/12/2026).
 *  - 06-homes p2: « OFFICIAL » painted twice over itself at two sizes (`./glyph-doubled-words.ts`, 16/12/2026).
 *  - 06-homes p1: a « T » whose middle lies past the page's right edge (`./glyph-runs.ts#isOutsideView`, 16/12/2026).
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

/** A specimen of the family « doubled word » (`./glyph-doubled-words.ts`), replayed on its page. */
interface DoubledWordSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1. */
  readonly page: number;
  /** The doubled word. */
  readonly word: string;
  /** How many times the page shows it, each painting counted once. */
  readonly shown: number;
  readonly date: string;
  readonly why: string;
}

const DOUBLED_WORD_SPECIMENS: readonly DoubledWordSpecimen[] = [
  {
    file: "docx-reel/06-homes-england-ims-registration-Word.pdf",
    page: 2,
    word: "OFFICIAL",
    shown: 2,
    date: "16/12/2026",
    why: "the header's marking, then the footer's painted white at 12 pt and black at 9.96 pt 2.88 pt lower, both centred",
  },
];

describe("text the page does not show is not published", () => {
  it("03-toolkit p1: the heading under the cover's navy fill is not published, the cover's own text is", async () => {
    const texts = textsOf(await pageOf("03-2025-12-08-guide-communications-toolkit-Word.pdf", 1));
    // Failure value: the last paragraph « Letter to Deputy Ministers », painted under the cover (page 2's heading).
    expect(texts.join(" | ")).not.toContain("Letter to Deputy Ministers");
    expect(texts.join(" | ")).toContain("For questions, please contact us:");
    expect(texts.join(" | ")).toContain("November 2025");
  }, 120_000);

  it("11-pmogo p1: the header « xxxx » under the cover's full-page picture is not published, the titles are", async () => {
    const texts = textsOf(await pageOf("11-pmogo-cra-2015-Word.pdf", 1));
    // FAILS WITH (16/12/2026): expected 'AGENCE DU REVENU DU CANADA | Plan de …' not to contain 'xxxx'
    // (a Word header painted, then the cover's opaque JPEG over it).
    expect(texts.join(" | ")).not.toContain("xxxx");
    expect(texts.join(" | ")).toContain("Octobre 2015");
    expect(texts.join(" | ")).toContain("AGENCE DU REVENU DU CANADA");
  }, 120_000);

  it("06-homes p1: a « T » set 0.24 pt before the page's right edge is a sliver, not a letter", async () => {
    const blocks = (
      await extractPdf(
        new Uint8Array(readFileSync(join(fixturesDir, "../docx-reel/06-homes-england-ims-registration-Word.pdf"))),
        "en",
        { pageLimit: 10_000 },
      )
    ).pages[0]!;
    // FAILS WITH (16/12/2026): expected [ …(2) ] to include 'The Housing and Regeneration Agency'
    expect(textsOf(blocks)).toContain("The Housing and Regeneration Agency");
  }, 120_000);

  for (const specimen of DOUBLED_WORD_SPECIMENS)
    it(`doubled word: ${specimen.file} p${String(specimen.page)}, « ${specimen.word} » as often as the page shows it`, async () => {
      const bytes = new Uint8Array(readFileSync(join(fixturesDir, "..", specimen.file)));
      const blocks = (await extractPdf(bytes, "en", { pageLimit: 10_000 })).pages[specimen.page - 1]!;
      // FAILS WITH (16/12/2026): expected 3 to be 2 (06-homes p2: « OFFICIAL » in the header, then twice in the footer)
      const all = textsOf(blocks).join(" ");
      expect(all.split(specimen.word).length - 1).toBe(specimen.shown);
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
