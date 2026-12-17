/** The lines beside a picture raised to its top edge, read in one go (`./pdf-region-order.ts#besideRun`), on real
 *  pages: what joins, and what must stay apart. Each failure value was seen on the page during the change of
 *  15/12/2026. NOT here: the synthetic cases (`./pdf-region-order.beside.test.ts`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../extractor/pdf";

const here = dirname(fileURLToPath(import.meta.url));
const textsOf = async (name: string, page: number): Promise<string[]> => {
  const bytes = new Uint8Array(readFileSync(join(here, "../../fixtures", name)));
  const { pages } = await extractPdf(bytes, "en", { firstPages: page });
  // Every block, a cell's or a column's too (17/12/2026: on a page with a table, the icon and its sentence became two
  // columns, `extractor/pdf-picture-zones.ts`).
  const texts: string[] = [];
  walkBlocks(pages[page - 1] ?? [], (block: IRBlock) => {
    texts.push("inlines" in block ? block.inlines.map((inline) => inline.text).join("") : "");
  });
  return texts;
};

describe("a column beside a picture, read in one go", () => {
  it("06-sshrcs p28: the sentence beside the icon is one paragraph", async () => {
    const texts = await textsOf(
      "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      28,
    );
    // Failure value (before): « … supplements granted » and « through partnered joint initiatives. » apart.
    expect(texts).toContain(
      "See the Joint Initiatives section for CGS M scholarships for awards and supplements granted through partnered joint initiatives.",
    );
  });

  it("06-sshrcs p47: a paragraph running two lines past the icon stays whole, the line set right below stays out", async () => {
    const texts = await textsOf(
      "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      47,
    );
    // Failure values: « … quality of the merit » cut from « review process … » at the icon's bottom edge; « n = 14 … »
    // cut from its second line by the column it does not continue.
    expect(texts).toContain(
      "100% of survey respondents rated the quality of the merit review process overall for Stage 1 and 2 as excellent (57%) or good (43%).",
    );
    expect(texts.some((text) => text.startsWith("n = 14 (7 Stage 1 and 7 Stage 2) (Stage 1:"))).toBe(true);
  });

  // 49-GrandSoissons p8 and 55-PA p15 were this file's specimens of labels beside a picture, until 17/12/2026: the owner
  // asked that the diagram and the pie be drawn whole, their labels in the picture (`figures/`). Their labels are no
  // longer lines to read beside a picture; what stays true is that none is left a paragraph.
  // FAILS WITH (17/12/2026, the old expectations): « expected [ '1.6. Eaux traitées', …(25) ] to include
  // 'Importations (V2) 809 m3' » and « expected [ …(5) ] to include '2 946' ».
  it("49-GrandSoissons p8 and 55-PA p15: the labels of the diagram and of the pie are drawn, no paragraph", async () => {
    // Failure values (before 17/12/2026): « Importations (V2) 809 m3 » and « 2 946 » paragraphs beside the picture.
    expect(await textsOf("pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf", 8)).not.toContain("Importations (V2) 809 m3");
    const pie = await textsOf("pdf/55-PA-Annual-Report-2022-Word.pdf", 15);
    expect(pie).not.toContain("2 946");
    expect(pie).not.toContain("547");
  });
});
