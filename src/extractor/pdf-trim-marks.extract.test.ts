/** Text in the bleed, outside the finished page the crop marks draw, is not published and not counted lost (the owner,
 *  07/12/2026, `sd-3776780` p7: the « e » of a neighbour page's hidden column, published as « Marie-e Antoinette »). */
import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";

/** A 472 x 648 page with crop marks 26.3 pt in (as `sd-3776780`), a paragraph, and one letter in the left bleed. */
async function pdfWithMarks(withMarks: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([472.2, 648]);
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.25 });
  if (withMarks) {
    for (const y of [621.6, 26.3]) {
      line(0, y, 15, y);
      line(457.2, y, 472.2, y);
    }
    for (const x of [26.3, 445.9]) {
      line(x, 633, x, 648);
      line(x, 0, x, 15);
    }
  }
  ["Christine Orban est née à Casablanca", "et a publié une vingtaine de livres"].forEach((text, index) =>
    page.drawText(text, { x: 60, y: 300 - index * 10, size: 8, font }),
  );
  page.drawText("q", { x: 11, y: 300, size: 8, font });
  return doc.save();
}

const textOf = (pages: unknown): string => JSON.stringify(pages);

describe("text outside the finished page drawn by crop marks", () => {
  it("is neither published nor counted lost: it is a deliberate removal", async () => {
    const result = await extractPdf(await pdfWithMarks(true));
    // Failure value: a published « q » (until 07/12/2026 the bleed was read as part of the page).
    expect(textOf(result.pages)).not.toContain('"q');
    expect(textOf(result.pages)).toContain("Casablanca");
    expect(result.textSource.deliberateRemovalsByPage[0]).toContain("q");
  });

  it("stays published on a page without marks: nothing says where the paper is cut", async () => {
    const result = await extractPdf(await pdfWithMarks(false));
    expect(textOf(result.pages)).toMatch(/"q/u);
  });
});
