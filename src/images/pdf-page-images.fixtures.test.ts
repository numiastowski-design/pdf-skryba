/** A PICTURE PAINTED TWICE IN THE SAME PLACE IS PUBLISHED ONCE (14/12/2026), on a real document. NOT here: the
 *  classification of a page's pictures (`pdf-page-images.test.ts`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../extractor/pdf";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(here, "../../fixtures", name)));

describe("a picture painted twice on the same box (`06-sshrcs` p34, the survey icon)", () => {
  it("is published once", async () => {
    // Word paints the purple survey icon (resource Image297, x 219.1 to 267.2, y 201.0 to 260.1) twice, on the very same
    // box. One icon shows on the page. Failure value: 2 image blocks, the second between the two « 100% » paragraphs.
    // FAILS WITH (before the fix): AssertionError: expected 2 to be 1
    const { pages } = await extractPdf(
      fixture("docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf"),
      "en",
      { firstPages: 34 },
    );
    const page = pages[33]!;
    expect(page.filter((block) => block.kind === "image").length).toBe(1);
  });
});

describe("the same pixels painted twice on the same box from two objects (`06-sshrcs` p59, the money bag, 16/12/2026)", () => {
  it("is one picture: placed once in its cell, never counted as lost", async () => {
    // Word paints the money bag from objects 361 and 289, same 67×67 pixels, on the same box (x 65 to 86.9, y 672.91 to
    // 694.81). One bag shows. Failure value: the second copy, which no cell can place, counted as a lost picture.
    const result = await extractPdf(
      fixture("docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf"),
      "en",
      { firstPages: 59 },
    );
    // FAILS WITH (16/12/2026): AssertionError: expected [ { id: '#3', why: 'absent' } ] to deeply equal []
    expect(result.imageLossByPage.get(58)?.places ?? []).toEqual([]);
    const table = result.pages[58]!.find((block) => block.kind === "table");
    const first = table?.kind === "table" ? table.rows[0]!.cells[0]!.blocks[0] : undefined;
    expect(first?.kind === "paragraph" ? first.inlines.filter((inline) => inline.image !== undefined).length : 0).toBe(
      1,
    );
  });
});

describe("a wide picture of a marker's height, alone on its line, is published (16/12/2026)", () => {
  it("14-policing p68: Figure 8's form strip stands between its paragraph and its caption", async () => {
    // Image396, 375 x 17 pt, the body 12 pt: a marker by its height, no word after it on its line, so placed nowhere.
    // FAILS WITH (16/12/2026): AssertionError: expected +0 to be 1
    const { pages } = await extractPdf(
      fixture("docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf"),
      "fr",
      { firstPages: 68 },
    );
    const page = pages[67]!;
    const at = page.findIndex((block) => block.kind === "image");
    expect(page.filter((block) => block.kind === "image").length).toBe(1);
    const next = page[at + 1];
    expect(next?.kind === "paragraph" ? next.inlines.map((inline) => inline.text).join("") : "").toMatch(/^Figure 8/u);
  });

  it("02-jvmalin p1: the cover's logo under a title of 30 pt", async () => {
    // Image9, 56 x 58 pt, under the twice-30-pt marker height. FAILS WITH (16/12/2026): AssertionError: expected +0 to be 1
    const { pages } = await extractPdf(fixture("docx-reel/02-jvmalin-guide-api-Word.pdf"), "fr", { firstPages: 1 });
    expect(pages[0]!.filter((block) => block.kind === "image").length).toBe(1);
  });
});

describe("the pictures of a page whose every word is turned (a `/Rotate 90` page read unrotated, 17/12/2026)", () => {
  it("47-GrandSoissons p29: the BANQUE des TERRITOIRES logo, the afaq logo and the footer strip are published", async () => {
    // Pages 29 to 40 carry `/Rotate 90`: their content is drawn turned, so every run is turned and the page walk stopped
    // before sorting the pictures (3 JPEG objects on the page). Failure value: 0 image blocks.
    // FAILS WITH (17/12/2026): AssertionError: expected [] to deeply equal [ 108, 827, 2024 ]
    const { pages } = await extractPdf(fixture("pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf"), "fr", {
      firstPages: 29,
    });
    // The afaq logo sits in the 1x2 table of the letterhead once the page is read turned (simple-tables and layout,
    // 17/12/2026): every picture of the page is counted, in a cell or not.
    const widths: (number | undefined)[] = [];
    walkBlocks(pages[28]!, (block) => {
      if (block.kind === "image") widths.push(block.ref.pixelWidth);
    });
    expect(widths.sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([108, 827, 2024]);
  });
});
