/** The heading ratio replayed on real pages: sub-headings set 1.17 to 1.18 times the body (Word « Heading 2 » at 14 pt
 *  over a 12 pt body, 13 pt over 11 pt) are headings, not body paragraphs (owner, 14/12/2026: « bold and big in the PDF
 *  staying bold and big in Confluence is enough »). Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { extractPdf } from "../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/docx-heading-reel");

const kindsOf = async (file: string, page: number): Promise<Map<string, string>> => {
  const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
  const kinds = new Map<string, string>();
  for (const block of pages[page - 1] ?? [])
    if (block.kind === "paragraph" || block.kind === "heading")
      kinds.set(
        block.inlines
          .map((inline) => inline.text)
          .join("")
          .trim(),
        block.kind === "heading" ? `h${String(block.level)}` : "paragraph",
      );
  return kinds;
};

describe("a line clearly bigger than the body is a heading", () => {
  it("07-gba p6: « Limitations » and « System Design » (14.04 pt over a 12 pt body, 1.17) are headings below « Analysis & Findings »", async () => {
    // FAILS WITH (15/12/2026, ratio 1.2): « Limitations » and « System Design » « paragraph ».
    const kinds = await kindsOf("07-gba-plus-analysis-report-virtual-assistant-Word.pdf", 6);
    expect(kinds.get("Analysis & Findings")).toBe("h1");
    // Their level is their size's rank in the document (14.04 is its third heading size): below « Analysis & Findings ».
    expect(kinds.get("Limitations")).toMatch(/^h[2-6]$/u);
    expect(kinds.get("System Design")).toMatch(/^h[2-6]$/u);
  });

  it("06-sshrc p63: « New in 2023-24 » (12.96 pt over an 11.04 pt body, 1.17) is a heading", async () => {
    // FAILS WITH (15/12/2026, ratio 1.2): « paragraph » (bold, at the look of the body-size « PARTNERSHIPS »).
    const kinds = await kindsOf("06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf", 63);
    expect(kinds.get("New in 2023-24")).toMatch(/^h\d$/u);
    expect(kinds.get("PARTNERSHIPS")).toBe("paragraph");
    // The scale is the whole document's: its 138 pages are read, 29 s alone on 15/12/2026, past 30 s under load.
  }, 180_000);
});
