import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts, rgb } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { ReaderError } from "doc-ir";
import type { ReplacementText } from "./fake-replacement-source.test.support";
import { extractPdf } from "./pdf";
import { FakeReplacementSource } from "./fake-replacement-source.test.support";
import { extractPdfReplacingPages } from "./replaced-pages.test.support";

const here = dirname(fileURLToPath(import.meta.url));

// Plan step 5: a PDF is read under the limits it is given (`ReaderLimits`), the product's when it is given none.
// Run: npx vitest run --project=main src/extractor/reader-limits.pdf.test.ts

const pagesPdf = async (count: number): Promise<Uint8Array> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < count; i++)
    doc.addPage([300, 200]).drawText(`page number ${i + 1}`, { x: 40, y: 100, size: 12, font });
  return doc.save();
};

/** A vector grid (one stroked line per border) of `rows` rows and `cols` columns on one page, one distinct word per cell. */
const gridPdf = async (rows: number, cols: number): Promise<Uint8Array> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const rh = 14;
  const cw = 70;
  const top = rows * rh + 40;
  const page = doc.addPage([cols * cw + 100, top + 40]);
  const ys = Array.from({ length: rows + 1 }, (_, r) => top - r * rh);
  const xs = Array.from({ length: cols + 1 }, (_, c) => 40 + c * cw);
  for (const y of ys)
    page.drawLine({ start: { x: xs[0]!, y }, end: { x: xs[cols]!, y }, thickness: 1, color: rgb(0, 0, 0) });
  for (const x of xs)
    page.drawLine({ start: { x, y: ys[0]! }, end: { x, y: ys[rows]! }, thickness: 1, color: rgb(0, 0, 0) });
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      page.drawText(`r${r + 1}c${c + 1}`, { x: xs[c]! + 4, y: ys[r]! - 10, size: 7, font });
  return doc.save();
};

const tablesOf = (pages: Awaited<ReturnType<typeof extractPdf>>["pages"]): number =>
  pages.flat().filter((b) => b.kind === "table").length;
const refusal = (run: () => Promise<unknown>): Promise<unknown> =>
  run().then(
    () => "read",
    (error: unknown) => error,
  );

describe("pdf — the page limit is the limit it is given", () => {
  it("a 3-page PDF is read by default and refused past pageLimit: 2, named DOCUMENT_TOO_MANY_PAGES", async () => {
    const bytes = await pagesPdf(3);
    expect((await extractPdf(bytes)).pages).toHaveLength(3);
    // FAILS WITH (limits ignored): expected 'read' to be an instance of ReaderError.
    const refused = await refusal(() => extractPdf(bytes, "en", { limits: { pageLimit: 2 } }));
    expect(refused).toBeInstanceOf(ReaderError);
    expect(refused).toMatchObject({ code: "DOCUMENT_TOO_MANY_PAGES", pageCount: 3 });
    expect((await extractPdf(bytes, "en", { limits: { pageLimit: 3 } })).pages).toHaveLength(3);
  });

  it("an explicit pageLimit option still wins over the limits (the bench lifts the cap that way)", async () => {
    const bytes = await pagesPdf(3);
    expect((await extractPdf(bytes, "en", { pageLimit: Infinity, limits: { pageLimit: 2 } })).pages).toHaveLength(3);
  });

  it("the entry with replaced pages takes the same limits", async () => {
    const bytes = await pagesPdf(3);
    const elsewhere = {
      recognize: async () => {
        throw new Error("no reading here");
      },
    } as unknown as Parameters<typeof extractPdfReplacingPages>[1];
    expect(await refusal(() => extractPdfReplacingPages(bytes, elsewhere, { limits: { pageLimit: 2 } }))).toMatchObject(
      {
        code: "DOCUMENT_TOO_MANY_PAGES",
      },
    );
    expect((await extractPdfReplacingPages(bytes, elsewhere)).pageCount).toBe(3);
  });
});

describe("pdf — the table caps are the limits it is given", () => {
  it("a 3 × 2 grid is a table by default, and is withheld and said under tableRows: 2", async () => {
    const bytes = await gridPdf(3, 2);
    expect(tablesOf((await extractPdf(bytes)).pages)).toBe(1);
    // FAILS WITH (limits ignored): expected 1 to be +0.
    const limited = await extractPdf(bytes, "en", { limits: { tableRows: 2 } });
    expect(tablesOf(limited.pages)).toBe(0);
    expect(limited.notices).toContainEqual({ kind: "table-withheld", count: 1 });
  });

  it("and under tableCols: 1", async () => {
    const limited = await extractPdf(await gridPdf(3, 2), "en", { limits: { tableCols: 1 } });
    expect(tablesOf(limited.pages)).toBe(0);
    expect(limited.notices).toContainEqual({ kind: "table-withheld", count: 1 });
  });

  // Review of 14/11/2026 (« keptNotices loses table-withheld »): after the scanned pages were read elsewhere, only the loss notices were composed
  // again, so a table withheld on a page kept as digital went unsaid.
  it("a table withheld on a digital page is still said after the document's scanned page was read elsewhere", async () => {
    const doc = await PDFDocument.load(await gridPdf(3, 2));
    const scanned = await PDFDocument.load(readFileSync(join(here, "../../fixtures/pdf/05c-Scan-Illisible.pdf")));
    const [scanPage] = await doc.copyPages(scanned, [0]);
    doc.addPage(scanPage);
    const elsewhere = new (class extends FakeReplacementSource {
      override async readPages(): Promise<ReplacementText[]> {
        return [{ text: "read" }];
      }
    })();
    const result = await extractPdfReplacingPages(await doc.save(), elsewhere, { limits: { tableRows: 2 } });
    expect(result.scannedPages).toBe(1);
    // FAILS WITH (notices composed again from the losses only): expected [] to deep equally contain { kind: 'table-withheld', count: 1 }.
    expect(result.notices ?? []).toContainEqual({ kind: "table-withheld", count: 1 });
  });

  it("the words of a withheld table are declared removed on purpose, and none without limits", async () => {
    const bytes = await gridPdf(3, 2);
    expect((await extractPdf(bytes)).textSource.deliberateRemovals).toEqual([]);
    expect((await extractPdf(bytes, "en", { limits: { tableRows: 2 } })).textSource.deliberateRemovals).toContain(
      "r3c2",
    );
  });
});
