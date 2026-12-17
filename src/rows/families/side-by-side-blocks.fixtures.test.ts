/** The specimens of the family « blocks side by side » (`./side-by-side-blocks.ts`), on their real pages. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "../../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** A block as a short outline: a paragraph its text, a table its rows of cells, anything else its kind. */
const outline = (block: IRBlock): unknown => {
  if (block.kind === "paragraph" || block.kind === "heading")
    return block.inlines
      .map((inline) => inline.text)
      .join("")
      .replace(/\s+/gu, " ")
      .trim();
  if (block.kind === "table") return block.rows.map((row) => row.cells.map((cell) => cell.blocks.map(outline)));
  return block.kind;
};

describe("blocks side by side: two contact blocks are one row of two cells (owner, 17/12/2026)", () => {
  it("38-SOP p7: [Responsible Officer … sjh107@leicester.ac.uk] | [Clinical Lead Appraiser … upon request.]", async () => {
    const bytes = new Uint8Array(readFileSync(join(fixtures, "pdf/38-SOP-Video-Appraisals-Word365.pdf")));
    const { pages } = await extractPdf(bytes, "en", { firstPages: 7 });
    const blocks = pages[6]!.map(outline);
    const at = blocks.indexOf("Contacts");
    // FAILS WITH (17/12/2026): expected 'Responsible Officer Clinical Lead Appraiser' to deeply equal [ [ [ …(10) ], [ …(3) ] ] ]
    // — the two blocks read across, line by line: a « WITHDRAWN » watermark drawn in letters crossed their gutter.
    expect(blocks[at + 1]).toEqual([
      [
        [
          "Responsible Officer",
          "Dr Stuart Hamilton",
          "East Midlands Forensic Pathology Unit",
          "Level 3, Robert Kilpatrick Clinical",
          "Sciences Building",
          "Leicester Royal infirmary",
          "Leicester",
          "LE2 7LX",
          "Tel: 0116 252 3221",
          "sjh107@leicester.ac.uk",
        ],
        ["Clinical Lead Appraiser", "Dr Sacha Kolar", "Email address: available upon request."],
      ],
    ]);
    expect(blocks[at + 2]).toBe("END OF DOCUMENT");
  });
});
