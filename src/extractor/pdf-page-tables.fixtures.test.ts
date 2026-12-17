/** The prose of a page that holds a table, beside a picture, on a real page (07-gba p7: Table 1 above, then a text
 *  column beside the Buchmann-Lajoie screenshot). NOT here: the picture's own measure (`paragraphs/pdf-aside-limits.ts`)
 *  nor the stage that reads a page without a grid (`pdf-page-stages.ts`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "./pdf";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(here, "../../fixtures", name)));
const textOf = (block: IRBlock): string => ("inlines" in block ? block.inlines.map((i) => i.text).join("") : "");

describe("07-gba p7: a text column beside a screenshot, on a page with a table", () => {
  it("is one paragraph, measured against its own lines' edge, not the page's", async () => {
    const { pages } = await extractPdf(
      fixture("docx-heading-reel/07-gba-plus-analysis-report-virtual-assistant-Word.pdf"),
      "en",
      { firstPages: 7 },
    );
    // Every block, a cell's too (17/12/2026: the column and the screenshot became one row of two cells,
    // `./pdf-picture-zones.ts`).
    const texts: string[] = [];
    walkBlocks(pages[6]!, (block: IRBlock) => {
      texts.push(textOf(block));
    });
    // Failure value: « Regarding … and other » then one paragraph per line, « features were designed … in mind. For »
    // first (the table stage read the prose without the picture: every line stopped 190 pt short of the page's margin).
    const paragraph = texts.find((text) => text.startsWith("Regarding the system design"));
    expect(paragraph).toMatch(/and other features were designed .* who use screen readers\.$/u);
  });
});
