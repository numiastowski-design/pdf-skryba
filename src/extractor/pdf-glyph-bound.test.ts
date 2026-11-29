/**
 * A page that paints more glyphs than `MAX_FILTERED_GLYPHS` keeps the text of the first ones, in paint order, cuts the
 * rest, and says so in a `pdf-text-unread` notice of reason `limit` (decided by the product owner: before, the whole
 * page lost its text). The real bound, on synthetic pages: 100 100 glyphs, then 99 990.
 */
import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { MAX_FILTERED_GLYPHS } from "./pdf-hidden-text";
import { extractPdf } from "./pdf";
import { readPdfSource } from "./pdf-source";

/** `lineCount` lines of 100 characters each, every line distinct (its number, then letters), one text object per line. */
const linesOf = (lineCount: number): string[] =>
  Array.from({ length: lineCount }, (_, i) => `${String(i).padStart(5, "0")}${"abcdefghij".repeat(10)}`.slice(0, 100));

const onePage = async (lines: readonly string[]): Promise<Uint8Array> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Courier);
  const page = doc.addPage([612, 792]);
  lines.forEach((line, i) => {
    page.drawText(line, { x: 20, y: 780 - i * 0.75, size: 0.7, font });
  });
  return doc.save();
};

const glyphTextOf = async (bytes: Uint8Array): Promise<string> => {
  const source = await readPdfSource(bytes, { shouldKeepGlyphs: () => true });
  return source.pages[0]!.glyphs.map((glyph) => glyph.text).join("");
};

const unreadOf = async (bytes: Uint8Array) =>
  ((await extractPdf(bytes)).notices ?? []).filter((notice) => notice.kind === "pdf-text-unread");

describe("a page past the glyph bound keeps its first glyphs and says the rest was cut", () => {
  it("🔴 1 001 lines of 100 glyphs: exactly the first 100 000 glyphs' text is kept", async () => {
    const lines = linesOf(1_001);
    const bytes = await onePage(lines);
    expect(MAX_FILTERED_GLYPHS).toBe(100_000);
    // The failing values differ: an empty page (the refusal) or 100 100 glyphs (no bound).
    expect(await glyphTextOf(bytes)).toBe(lines.join("").slice(0, MAX_FILTERED_GLYPHS));
  }, 120_000);

  it("🔴 the cut is said: one `pdf-text-unread` notice of reason `limit` for that page", async () => {
    const bytes = await onePage(linesOf(1_001));
    expect(await unreadOf(bytes)).toEqual([
      { kind: "pdf-text-unread", reason: "limit", count: 1, pages: [{ from: 1, to: 1 }], more: 0 },
    ]);
  }, 120_000);

  it("a page below the bound is unchanged: all its glyphs, no notice", async () => {
    const lines = [...linesOf(999), "0".repeat(90)];
    const bytes = await onePage(lines);
    expect(await glyphTextOf(bytes)).toBe(lines.join(""));
    expect(await unreadOf(bytes)).toEqual([]);
  }, 120_000);
});
