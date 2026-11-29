/**
 * A page that paints more glyphs than `MAX_FILTERED_GLYPHS` keeps the text of the first ones, in paint order, cuts the
 * rest, and says so in a `pdf-text-unread` notice of reason `limit` — for ANY count past the bound (decided by the
 * product owner: before, the whole page lost its text, and past a million glyphs the whole document was refused). The
 * cut is made by the operator reader itself: no glyph past the bound is decoded, and every consumer (glyph filter,
 * second pass, `page.operators`) sees the same cut page. The real bound, on synthetic pages.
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

/** The page's glyph text, its `hasCutText` flag, and how many glyph objects its OPERATORS carry (what the reader built). */
const readPage = async (bytes: Uint8Array) => {
  const page = (await readPdfSource(bytes, { shouldKeepGlyphs: () => true })).pages[0]!;
  const builtGlyphs = page.operators
    .filter((op) => op.operator === "showText" || op.operator === "showSpacedText")
    .flatMap((op) => (op.operands as unknown[][])[0]!)
    .filter((item) => typeof item !== "number").length;
  return { text: page.glyphs.map((glyph) => glyph.text).join(""), cut: page.hasCutText === true, builtGlyphs };
};

const unreadOf = async (bytes: Uint8Array) =>
  ((await extractPdf(bytes)).notices ?? []).filter((notice) => notice.kind === "pdf-text-unread");

const LIMIT_NOTICE = { kind: "pdf-text-unread", reason: "limit", count: 1, pages: [{ from: 1, to: 1 }], more: 0 };

describe("a page past the glyph bound keeps its first glyphs and says the rest was cut", () => {
  it("exactly 100 000 glyphs: all kept, not cut, no notice", async () => {
    expect(MAX_FILTERED_GLYPHS).toBe(100_000);
    const lines = linesOf(1_000);
    const bytes = await onePage(lines);
    expect(await readPage(bytes)).toEqual({ text: lines.join(""), cut: false, builtGlyphs: 100_000 });
    expect(await unreadOf(bytes)).toEqual([]);
  }, 120_000);

  it("🔴 100 001 glyphs: the first 100 000 kept, the page cut, the 100 001st never built, the `limit` notice", async () => {
    const lines = [...linesOf(1_000), "Z"];
    const bytes = await onePage(lines);
    expect(await readPage(bytes)).toEqual({ text: lines.join("").slice(0, 100_000), cut: true, builtGlyphs: 100_000 });
    expect(await unreadOf(bytes)).toEqual([LIMIT_NOTICE]);
  }, 120_000);

  it("🔴 1 500 000 glyphs: the document is NOT refused, the page keeps its first 100 000 glyphs and says it was cut", async () => {
    // 14 000 more strings of 100 glyphs: one string of 1 400 000 would meet the content parser's string bound first.
    const lines = [...linesOf(1_000), ...Array.from({ length: 14_000 }, () => "Q".repeat(100))];
    const bytes = await onePage(lines);
    expect(await readPage(bytes)).toEqual({ text: lines.slice(0, 1_000).join(""), cut: true, builtGlyphs: 100_000 });
    expect(await unreadOf(bytes)).toEqual([LIMIT_NOTICE]);
  }, 120_000);

  it("a page below the bound is unchanged: all its glyphs, no notice", async () => {
    const lines = [...linesOf(999), "0".repeat(90)];
    const bytes = await onePage(lines);
    expect(await readPage(bytes)).toEqual({ text: lines.join(""), cut: false, builtGlyphs: 99_990 });
    expect(await unreadOf(bytes)).toEqual([]);
  }, 120_000);
});
