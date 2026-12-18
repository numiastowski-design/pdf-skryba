/** The word of a diagonal watermark drawn as letter shapes, written at the top of each page that carries it (the owner,
 *  18/12/2026). Reads a PDF with our reader. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";

const bytesOf = (file: string): Uint8Array =>
  new Uint8Array(readFileSync(join(import.meta.dirname, "../../fixtures", file)));

describe("a diagonal watermark's word is the first paragraph of its page", () => {
  const reading = extractPdf(bytesOf("pdf/38-SOP-Video-Appraisals-Word365.pdf"));

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9])(
    "🔴 38-SOP p%i opens with « WITHDRAWN » in bold",
    async (page) => {
      // FAILS WITH (18/12/2026): AssertionError: expected { kind: 'paragraph', …(2) } to deeply equal
      // { kind: 'paragraph', …(1) }.
      expect((await reading).pages[page - 1]![0]).toEqual({
        kind: "paragraph",
        inlines: [{ text: "WITHDRAWN", marks: ["strong"] }],
      });
    },
    120_000,
  );

  it("🔴 the conservation source holds it once per page, as letters the page may publish", async () => {
    // FAILS WITH (18/12/2026): AssertionError: expected [] to have a length of 1 but got +0.
    const { textSource, pages } = await reading;
    expect(pages).toHaveLength(9);
    for (const [pageIndex, runs] of textSource.runs.entries()) {
      expect(runs.filter((run) => run.text === "WITHDRAWN")).toHaveLength(1);
      expect(textSource.reference.pages[pageIndex]!.filter((run) => run.text === "WITHDRAWN")).toEqual([
        expect.objectContaining({ isRotated: true }),
      ]);
    }
  }, 120_000);
});
