/**
 * The shape of what `extractPdf` returns (lot 10B characterisation): which keys exist only when there is something to say
 * (images, notices, OCR-layer pages, detected tables), so that a consumer testing `"images" in result` or `result.images
 * !== undefined` reads the same thing as before the function was cut into stages. Documents are small ones a PDF writer built, frozen
 * (14/12/2026): a line of text, and with it an 8 x 8 grey PNG for the image case.
 */
import { describe, expect, it } from "vitest";
import { builtPdf } from "./built-pdf.test.support";

import { extractPdf } from "./pdf";

const textPdf = (withImage: boolean): Uint8Array =>
  builtPdf("pdf.result", withImage ? "text and an image" : "text only");

describe("extractPdf: the keys of the result", () => {
  it("a text-only document carries no images, no notices, no OCR pages and no detected tables", async () => {
    const result = await extractPdf(textPdf(false));
    expect(Object.keys(result).sort()).toEqual([
      "cost",
      "documentFacts",
      "flattenedGridPages",
      "imageLossByPage",
      "pages",
      "scannedPageIndices",
      "textSource",
      "textUnreadByPage",
      "unreadObjectsByPage",
    ]);
    expect(result.scannedPageIndices).toEqual([]);
    // Always present; empty on a document with no one-column grid published flat (20/11/2026).
    expect(result.flattenedGridPages).toEqual([]);
    // Always present, empty when every page was read (16/11/2026).
    expect([...result.textUnreadByPage.entries()]).toEqual([]);
    // Always present, empty when every XObject was read (24/11/2026).
    expect([...result.unreadObjectsByPage.entries()]).toEqual([]);
    expect([...result.imageLossByPage.entries()]).toEqual([[0, { slow: 0, unreadable: 0, places: [] }]]);
    expect(result.textSource.deliberateRemovals).toEqual([]);
    expect(result.textSource.runs.map((page) => page.map((r) => r.text).join(""))).toEqual([
      expect.stringContaining("A plain paragraph"),
    ]);
    expect(Object.keys(result.textSource.runs[0]![0]!).sort()).toEqual([
      "fontSize",
      "hasEOL",
      "text",
      "width",
      "x",
      "y",
    ]);
  }, 60_000);

  it("a document with a large picture publishes it, and says which page placed it", async () => {
    const result = await extractPdf(textPdf(true));
    expect(result.images).toHaveLength(1);
    expect([...result.pagesOfImage!.values()].map((pages) => [...pages])).toEqual([[0]]);
    expect(result.pages[0]!.some((b) => b.kind === "image")).toBe(true);
    expect(result.imageLossByPage.get(0)).toEqual({ slow: 0, unreadable: 0, places: [] });
  }, 60_000);
});
