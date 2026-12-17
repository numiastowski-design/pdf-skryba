/** A page with `/Rotate` read as it is shown (17/12/2026, the owner's decision: « every row one line, published as a
 *  table »). `47-GrandSoissons` pp. 29-40 are `/Rotate 90`: their amortisation tables are drawn sideways in user space,
 *  so their whole body was rotated text, left out of the table detection, and each table came out as one paragraph of
 *  numbers with the next row's number glued to the end of the last. Read in the shown frame (`./page-rotation.ts`), the
 *  ruled grid is found like any other.
 *  WRITTEN LIMIT (17/12/2026): on pp. 29, 33 and 37 the two framed boxes side by side above the table (« Emprunteur… »
 *  and « Capital prêté… ») come out line by line across both boxes. A table page reads its page columns only around a
 *  picture (`./pdf-picture-zones.ts`), and the two boxes' baselines stand 2.8 pt apart, so no line straddles the cut.
 *  Before, the same boxes were glued to the footnote and the table to them: the page is better, not yet right. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import type { IRTable } from "doc-ir/internal";
import { extractPdf } from "./pdf";

const here = dirname(fileURLToPath(import.meta.url));
const bytes = new Uint8Array(
  readFileSync(join(here, "../../fixtures/pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf")),
);

const textOf = (block: IRBlock): string =>
  block.kind === "paragraph" || block.kind === "heading" ? block.inlines.map((inline) => inline.text).join("") : "";
const cellText = (table: IRTable, row: number, column: number): string =>
  (table.rows[row]?.cells[column]?.blocks ?? []).map(textOf).join(" ").replace(/\s+/g, " ").trim();
/** The amortisation tables of a page: the tables whose first cell is « N° d'échéance ». p29 also holds the letterhead
 *  read as two cells beside its logo (`./pdf-picture-zones.ts`), not counted here. */
const tablesOf = (page: readonly IRBlock[]): IRTable[] =>
  page.filter((block): block is IRTable => block.kind === "table" && cellText(block, 0, 0) === "N° d'échéance");
const firstColumn = (table: IRTable): string[] => table.rows.map((_, row) => cellText(table, row, 0));

describe("47-GrandSoissons: the amortisation tables of the /Rotate 90 pages", () => {
  let pages: IRBlock[][] = [];
  beforeAll(async () => {
    pages = (await extractPdf(bytes, "fr", { pageLimit: Number.POSITIVE_INFINITY })).pages;
  }, 180_000);

  it("p29: one table of 9 columns, its header on top, one row per échéance", () => {
    // FAILS WITH (17/12/2026): expected [] to have a length of 1 but got +0 (no table: « 1 22/08/2023 2,53 … 0,00 2 »).
    const tables = tablesOf(pages[28]!);
    expect(tables).toHaveLength(1);
    const table = tables[0]!;
    expect(table.rows[0]!.cells).toHaveLength(9);
    expect(firstColumn(table)).toEqual(["N° d'échéance", "1", "2", "3", "4", "5", "6", "7", "8"]);
    expect(cellText(table, 1, 1)).toBe("22/08/2023");
    expect(cellText(table, 8, 8)).toBe("0,00");
  });

  it("p32: the Total is the last row, out of the header", () => {
    const tables = tablesOf(pages[31]!);
    expect(tables).toHaveLength(1);
    const table = tables[0]!;
    expect(firstColumn(table)).toEqual(["N° d'échéance", "40", "Total"]);
    expect(cellText(table, 0, 1)).not.toContain("Total");
  });

  it("pp. 29-40: every page holds one table", () => {
    const counts = pages.slice(28, 40).map((page) => tablesOf(page).length);
    expect(counts).toEqual(Array.from({ length: 12 }, () => 1));
  });
});
