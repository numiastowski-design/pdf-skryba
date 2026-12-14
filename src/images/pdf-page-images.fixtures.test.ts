/** A PICTURE PAINTED TWICE IN THE SAME PLACE IS PUBLISHED ONCE (14/12/2026), on a real document. NOT here: the
 *  classification of a page's pictures (`pdf-page-images.test.ts`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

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
