/** The specimens of the family « picture row » (`./picture-row.ts`) on their real pages. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "../../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** The kinds of a table's cells' blocks, or the block's kind. */
const shape = (block: IRBlock): unknown =>
  block.kind === "table"
    ? block.rows.map((row) => row.cells.map((cell) => cell.blocks.map((inner) => inner.kind)))
    : block.kind;

describe("picture row: a row of logos is one row of cells (owner, 17/12/2026)", () => {
  it("38-SOP p1: the two logos side by side", async () => {
    const bytes = new Uint8Array(readFileSync(join(fixtures, "pdf/38-SOP-Video-Appraisals-Word365.pdf")));
    const { pages } = await extractPdf(bytes, "en", { firstPages: 1 });
    // FAILS WITH (17/12/2026): expected 'image' to deeply equal [ [ [ 'image' ], [ 'image' ] ] ] — stacked.
    // The page's first block is its watermark word since 18/12/2026.
    expect(shape(pages[0]![1]!)).toEqual([[["image"], ["image"]]]);
  });

  it("31-Guide p1: the five logos side by side", async () => {
    const bytes = new Uint8Array(readFileSync(join(fixtures, "pdf/31-Guide-Demarche-AAP-LibreOffice.pdf")));
    const { pages } = await extractPdf(bytes, "fr", { firstPages: 1 });
    // FAILS WITH (17/12/2026): expected [ [ [ 'image' ], [ 'image' ] ] ] to deeply equal [ [ [ 'image' ], …(4) ] ] —
    // two in a table, three stacked.
    expect(shape(pages[0]![0]!)).toEqual([[["image"], ["image"], ["image"], ["image"], ["image"]]]);
  });
});
