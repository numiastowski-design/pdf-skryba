/** Text in the bleed, outside the finished page the crop marks draw, is not published and not counted lost (the owner,
 *  07/12/2026, `sd-3776780` p7: the « e » of a neighbour page's hidden column, published as « Marie-e Antoinette »). */
import { describe, expect, it } from "vitest";
import { builtPdf } from "./built-pdf.test.support";

import { extractPdf } from "./pdf";

/** A 472 x 648 page with crop marks 26.3 pt in (as `sd-3776780`), a paragraph, and one letter in the left bleed. */
const pdfWithMarks = (withMarks: boolean): Uint8Array =>
  builtPdf("pdf-trim-marks.extract", withMarks ? "with crop marks" : "without crop marks");

const textOf = (pages: unknown): string => JSON.stringify(pages);

describe("text outside the finished page drawn by crop marks", () => {
  it("is neither published nor counted lost: it is a deliberate removal", async () => {
    const result = await extractPdf(pdfWithMarks(true));
    // Failure value: a published « q » (until 07/12/2026 the bleed was read as part of the page).
    expect(textOf(result.pages)).not.toContain('"q');
    expect(textOf(result.pages)).toContain("Casablanca");
    expect(result.textSource.deliberateRemovalsByPage[0]).toContain("q");
  });

  it("stays published on a page without marks: nothing says where the paper is cut", async () => {
    const result = await extractPdf(pdfWithMarks(false));
    expect(textOf(result.pages)).toMatch(/"q/u);
  });
});
