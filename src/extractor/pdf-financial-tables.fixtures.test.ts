/**
 * Tables of real annual reports, read off the page (owner's review of 15/12/2026, pages published by the app):
 *  - 06 p9: two ruled tables SIDE BY SIDE, a white gutter between them that no rule crosses, were one table of four
 *    columns, their rows mixed (`tables/detect/side-by-side-grids.ts`);
 *  - 05 p8: the title of a second table, a line alone in its row that runs over the columns of the table above, was a
 *    row of that table, and the two tables one (`rows/pdf-row-zones.ts#rowPlaceOf`).
 * Each test holds a WITNESS: the words of the page are all still published.
 * This file belongs to the `pdf` batch of `vitest.config.ts`: it reads PDFs with our reader.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "./pdf";

const here = dirname(fileURLToPath(import.meta.url));

const pageOf = async (name: string, page: number): Promise<IRBlock[]> => {
  const bytes = new Uint8Array(readFileSync(join(here, "../../fixtures/docx-heading-reel", `${name}-Word.pdf`)));
  return (await extractPdf(bytes, "en", { pageLimit: 10_000 })).pages[page - 1]!;
};
const textOf = (block: IRBlock): string => ("inlines" in block ? block.inlines.map((i) => i.text).join("") : "");
const cellText = (cell: { blocks: readonly IRBlock[] }): string => cell.blocks.map(textOf).join(" ").trim();
const tablesOf = (blocks: readonly IRBlock[]) => blocks.flatMap((block) => (block.kind === "table" ? [block] : []));
const firstColumn = (table: ReturnType<typeof tablesOf>[number]): string[] =>
  table.rows.map((row) => cellText(row.cells[0]!).replace(/\s+/gu, " "));

describe("06 p9: two ruled tables side by side are two tables (15/12/2026)", () => {
  it("SOCIAL SCIENCES and HUMANITIES come out as two tables of two columns, rows in their own order", async () => {
    const blocks = await pageOf("06-sshrcs-performance-in-2023-24_report-on-competitions-final-e", 9);
    const tables = tablesOf(blocks);
    expect(tables.map(firstColumn)).toEqual([
      [
        "SOCIAL SCIENCES",
        "Education",
        "Management, Business, Administrative Studies",
        "Psychology",
        "Political Science",
        "Economics",
        "Sociology",
        "Anthropology",
        "Linguistics",
        "Social Work",
        "Geography",
        "Law",
        "Urban and Regional Studies, Environmental Studies",
        "Criminology",
        "Archaeology",
        "Industrial Relations",
        "Demography",
        "Folklore",
      ],
      [
        "HUMANITIES",
        "Fine Arts",
        "Literature and Modern Languages",
        "History",
        "Communications and Media Studies",
        "Philosophy",
        "Religious Studies",
        "Library and Information Science",
        "Classics, Classical and Dead Languages",
        "Mediaeval Studies",
        "Archival Science",
      ],
    ]);
    expect(tables.map((table) => table.rows[1]!.cells.map(cellText))).toEqual([
      ["Education", "17.0%"],
      ["Fine Arts", "23.3%"],
    ]);
  }, 120_000);
});

describe("05 p8: a title between two stacked tables is no row of them (15/12/2026)", () => {
  it("« ... by Industry and Country » is published outside any table, and the first table ends at « Percentage »", async () => {
    const blocks = await pageOf("05-canada-account-annual-report-march-31-2024-final_en", 8);
    const title = "Commercial and Sovereign Exposure by Industry and Country";
    const tables = tablesOf(blocks);
    expect(tables.some((table) => JSON.stringify(table).includes(title))).toBe(false);
    expect(blocks.filter((block) => block.kind !== "table").map(textOf)).toContain(title);
    expect(firstColumn(tables[0]!).at(-1)).toBe("Percentage");
    // Witness: the second table's rows are still a table.
    expect(tables.some((table) => firstColumn(table).includes("CEBA (various)"))).toBe(true);
  }, 120_000);
});

describe("05 p10: the financial statements are tables (16/12/2026)", () => {
  it("« Statement of Receivables » and « Statement of Revenue and Expenses » come out as tables, row by row", async () => {
    const blocks = await pageOf("05-canada-account-annual-report-march-31-2024-final_en", 10);
    const rows = tablesOf(blocks).flatMap((table) => table.rows.map((row) => row.cells.map(cellText)));
    // FAILS WITH (16/12/2026): no table on the page — every line a paragraph, « CEBA loans receivable 3 8,508 40,153 »
    // (tabs and 2.4 pt table regions walled the gutters; the header bar was no rule; « Revenue » touched the line under).
    expect(rows).toContainEqual(["CEBA loans receivable", "3", "8,508", "40,153"]);
    expect(rows).toContainEqual(["Loan interest and guarantee fees", "", "831", "823"]);
    expect(rows).toContainEqual(["Recovery of amounts previously expensed", "3", "2,574", "-"]);
    // Witness: the headers stay above their figures, out of the first row.
    expect(rows.some((row) => row[0]!.includes("CEBA loans receivable") && row[0] !== "CEBA loans receivable")).toBe(
      false,
    );
  }, 120_000);
});

describe("05 p7: a title over a ruled table is no row of it (15/12/2026)", () => {
  it("« Exposure by Currency » is published above its table, whose rows keep their nine columns", async () => {
    const blocks = await pageOf("05-canada-account-annual-report-march-31-2024-final_en", 7);
    const title = "Exposure by Currency";
    const tables = tablesOf(blocks);
    expect(tables.some((table) => JSON.stringify(table).includes(title))).toBe(false);
    expect(blocks.filter((block) => block.kind !== "table").map(textOf)).toContain(title);
    const rows = tables.flatMap((table) => table.rows.map((row) => row.cells.map(cellText)));
    expect(rows).toContainEqual(["Canadian", "47,274", "47,274", "-", "98", "71,917", "71,917", "-", "99"]);
    // Witness: the country table above keeps its rows.
    expect(rows).toContainEqual(["China", "255", "-", "-", "-", "255", "1", "279", "1"]);
  }, 120_000);
});
