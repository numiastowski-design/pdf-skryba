/**
 * The DOCUMENT's glyph bound (global review of 11/12/2026): a form of 50 000 glyphs drawn by N pages of 80 bytes each
 * made a 13 KB file cost 92 s at 40 pages, linear in N, with no ceiling across the document (`MAX_FILTERED_GLYPHS` is a
 * page's). Past `MAX_DOCUMENT_GLYPHS` painted on the whole document, every later page is cut like a page past its own
 * bound: its text is that of the glyphs still allowed, and it carries `hasCutText` (the `limit` notice).
 */
import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { MAX_DOCUMENT_GLYPHS, MAX_FILTERED_GLYPHS } from "./pdf-hidden-text";
import { readPdfSource } from "./pdf-read";

/** One page of exactly `MAX_FILTERED_GLYPHS` glyphs, embedded as a form and drawn by `pageCount` pages. */
const formOnPages = async (pageCount: number): Promise<Uint8Array> => {
  const source = await PDFDocument.create();
  const font = await source.embedFont(StandardFonts.Courier);
  const page = source.addPage([612, 792]);
  for (let line = 0; line < MAX_FILTERED_GLYPHS / 100; line++)
    page.drawText("abcdefghij".repeat(10), { x: 20, y: 780 - line * 0.75, size: 0.7, font });
  const doc = await PDFDocument.create();
  const [form] = await doc.embedPdf(await source.save());
  for (let index = 0; index < pageCount; index++) doc.addPage([612, 792]).drawPage(form!);
  return doc.save();
};

describe("the document's glyph bound", () => {
  it("🔴 past a million glyphs on the document, the later pages are cut and say so", async () => {
    expect(MAX_DOCUMENT_GLYPHS).toBe(1_000_000);
    const pages = (await readPdfSource(await formOnPages(11), { shouldKeepGlyphs: () => true })).pages;
    expect(pages.map((page) => [page.glyphs.length, page.hasCutText === true])).toEqual([
      ...Array.from({ length: 10 }, () => [MAX_FILTERED_GLYPHS, false]),
      [0, true],
    ]);
  }, 300_000);
});
