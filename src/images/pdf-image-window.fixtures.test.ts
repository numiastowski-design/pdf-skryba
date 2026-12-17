/** A PICTURE IS PLACED AND PUBLISHED AS THE PAGE SHOWS IT: cut to its clip (07/12/2026, the owner's word). On a real
 *  document. NOT here: the window's arithmetic (`pdf-image-window.test.ts`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "../extractor/pdf";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(here, "../../fixtures", name)));

/** A block by its kind, a picture by its drawn width. */
const shapeOfBlock = (block: IRBlock): string =>
  block.kind === "image" ? `image ${String(Math.round(block.ref.widthPt ?? 0))}` : block.kind;
/** The top-level blocks of a page; a row of pictures (`./families/picture-row.ts`) by its pictures, in order. */
const shapeOf = (page: readonly IRBlock[]): string[] =>
  page.flatMap((block) =>
    block.kind === "table" &&
    block.rows.length === 1 &&
    block.rows[0]!.cells.every((cell) => cell.blocks.every((inner) => inner.kind === "image"))
      ? block.rows[0]!.cells.flatMap((cell) => cell.blocks.map(shapeOfBlock))
      : [shapeOfBlock(block)],
  );

describe("a picture cut by its clip (`31-Guide` p1, the GIEE logo)", () => {
  it("stands in the row of logos, as wide as its window, before the title", async () => {
    // The GIEE logo is a 597 × 844 px transparent sheet drawn 172.5 pt wide; its clip keeps 71.3 pt of it (x 368.9 to
    // 440.2, y 701.0 to 764.3). Failure value: the sheet, 173 pt wide, last on the page in a table of one cell (its foot
    // reached 71.5 pt into the title, so it overlapped the text and went under it).
    const { pages } = await extractPdf(fixture("pdf/31-Guide-Demarche-AAP-LibreOffice.pdf"), "fr", { firstPages: 1 });
    const shape = shapeOf(pages[0]!);
    const giee = shape.indexOf("image 71");
    expect(giee).toBeGreaterThan(0);
    expect(giee).toBeLessThan(shape.indexOf("heading"));
    expect(JSON.stringify(pages[0])).not.toContain('"widthPt":172.5');
  });
});
