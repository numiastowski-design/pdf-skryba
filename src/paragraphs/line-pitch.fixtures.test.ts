/** Two paragraphs a paragraph's space apart, in a segment whose median gap is no line pitch (`./line-pitch.ts`), and two
 *  contents entries whose first leader Word shortened (`./pdf-paragraphs.ts#junctionOf`), replayed on their real pages:
 *  each must come out as two paragraphs. Specimens of the review of 17/12/2026, judged on the PDF page itself. Reads
 *  PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures");

const texts = (blocks: readonly IRBlock[]): string[] => {
  const found: string[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph" || block.kind === "heading")
      found.push(
        block.inlines
          .map((inline) => inline.text)
          .join("")
          .replace(/\s+/gu, " ")
          .trim(),
      );
  });
  return found;
};

/** One specimen: the end of the upper paragraph and the start of the lower one, which must be two paragraphs. */
interface Specimen {
  file: string;
  page: number;
  ends: string;
  opens: string;
}

const SPECIMENS: readonly Specimen[] = [
  // Paragraphs of two lines: the median gap is the paragraph gap.
  {
    file: "docx-reel/07-moj-data-sharing-guidance-Word.pdf",
    page: 25,
    ends: "www.gov.uk/government/publications",
    opens: "Any enquiries regarding this publication",
  },
  // Short lines and tables pull the page's median to 18.7 pt; the block is set at 15.0.
  { file: "pdf/18-Composition-Reelle.pdf", page: 1, ends: "une première fois.", opens: "La cote provisoire" },
  // « … (TUPE) ... 19 », a leader of three dots, then « SECTION 5: … 20 ».
  {
    file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf",
    page: 3,
    ends: "(TUPE) ... 19",
    opens: "SECTION 5: TENDER",
  },
];

describe("two paragraphs a paragraph's space apart, or two contents entries, stay two", () => {
  for (const specimen of SPECIMENS) {
    it(`${specimen.file} p${String(specimen.page)}: « …${specimen.ends} » then « ${specimen.opens}… »`, async () => {
      const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))), "en", {
        firstPages: specimen.page,
      });
      const page = texts(pages[specimen.page - 1] ?? []);
      // FAILS WITH (17/12/2026, all three): AssertionError: expected false to be true — on 07-moj p25, « …publications
      // Any enquiries… » was one paragraph.
      expect(page.some((text) => text.endsWith(specimen.ends))).toBe(true);
      expect(page.some((text) => text.startsWith(specimen.opens))).toBe(true);
    }, 120_000);
  }
});
