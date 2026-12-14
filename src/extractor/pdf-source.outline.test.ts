import { describe, expect, it } from "vitest";
import { builtPdf } from "./built-pdf.test.support";

import { readPdfSource } from "./pdf-read";

/** A 2-page PDF whose outline is: A > (A1, A2), B. Built with the low-level objects (/First /Last /Next /Parent) by a
 *  PDF writer, then frozen (14/12/2026). */
const pdfWithOutline = (): Uint8Array => builtPdf("pdf-source.outline", "an outline");

describe("readPdfSource outline", () => {
  it("flattens the bookmarks in reading order with their depth", async () => {
    const source = await readPdfSource(pdfWithOutline());
    expect(source.outline).toStrictEqual([
      { title: "A", depth: 1 },
      { title: "A1", depth: 2 },
      { title: "A2", depth: 2 },
      { title: "B", depth: 1 },
    ]);
  });

  it("gives no outline to a PDF without bookmarks", async () => {
    expect((await readPdfSource(builtPdf("pdf-source.outline", "one blank page"))).outline).toBeUndefined();
  });
});
