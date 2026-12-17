/** The vector figures on real pages, for what is no family: where a figure's labels start (17/12/2026). NOT here: the
 *  families' specimens (`./families/families.fixtures.test.ts`), the figures on synthetic marks
 *  (`./vector-figures.test.ts`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../extractor/pdf";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(here, "../../fixtures", name)));

describe("49-GrandSoissons p8, the flow diagram « Bilan des volumes » (17/12/2026)", () => {
  it("is drawn whole: its left boxes « Production (V1) » and « Importations (V2) » are in the picture, not paragraphs", async () => {
    // Its ink is one touch group from x 26 to 571. Its labels started from the page's first run near it, the heading
    // number « 1.6.1. » above it, and grew into the heading's twelve words: the group was refused, and only its right
    // part (from x 151) was drawn, from another seed. Failure value: « Production (V1) 102 618 m3 » a paragraph.
    // FAILS WITH (17/12/2026): « AssertionError: expected [ 'Production (V1) 102 618 m3', …(1) ] to deeply equal [] ».
    const { pages } = await extractPdf(fixture("pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf"), "fr", {
      firstPages: 8,
    });
    const texts: string[] = [];
    const alts: string[] = [];
    walkBlocks(pages[7]!, (block) => {
      if (block.kind === "paragraph" || block.kind === "heading")
        texts.push(block.inlines.map((inline) => inline.text).join(""));
      if (block.kind === "image" && block.ref.mimeType === "image/svg+xml") alts.push(block.alt ?? "");
    });
    expect(texts.filter((text) => text.includes("Production (V1)") || text.includes("Importations (V2)"))).toEqual([]);
    expect(alts.some((alt) => alt.includes("Production (V1)") && alt.includes("Importations (V2)"))).toBe(true);
    // The section's heading stays text.
    expect(texts.some((text) => text.includes("Bilan des volumes mis en œuvre"))).toBe(true);
  });
});

describe("30-Bulletin p1, the level bars of the « Niveau atteint » column (owner, 17/12/2026: each a picture in its cell)", () => {
  it("each row's cell of that column holds one drawn picture", async () => {
    // Each row paints its level as two or three coloured rectangles side by side in the last cell, no word in it. They
    // were no figure and no picture: the column came out empty. Failure value: no image in the last cell of any row.
    // FAILS WITH (17/12/2026): « AssertionError: expected [ +0, +0, +0 ] to deeply equal [ 1, 1, 1 ] ».
    const { pages } = await extractPdf(fixture("pdf/30-Bulletin-Fusion-Et-Couleur.pdf"), "fr");
    const table = pages[0]!.find((block) => block.kind === "table");
    const rows = table?.kind === "table" ? table.rows : [];
    const lastCells = rows
      .filter((row) => /Francais|Mathematiques|Histoire/u.test(JSON.stringify(row.cells[0])))
      .map((row) => row.cells[row.cells.length - 1]!.blocks.filter((block) => block.kind === "image").length);
    expect(lastCells).toEqual([1, 1, 1]);
  });
});
