/** Ruled Word tables whose borders run under part of the table only, on a real report (18, statistics annex, 16/12/2026):
 *  outer borders of different heights (`tables/detect/vector-grid.ts#outerBorders`), and column separators under the
 *  rows that have columns only (`tables/refine/partial-separators.ts`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "./pdf";

type TableBlock = Extract<IRBlock, { kind: "table" }>;

const here = dirname(fileURLToPath(import.meta.url));
const FILE = "docx-heading-reel/18-rapport-annuel-vie-privee-2021-2022-Word.pdf";

const cellTexts = (table: TableBlock): string[][] =>
  table.rows.map((row) =>
    row.cells.map((cell) => {
      const texts: string[] = [];
      walkBlocks(cell.blocks, (block) => {
        if (block.kind === "paragraph" || block.kind === "heading")
          texts.push(block.inlines.map((inline) => inline.text).join(""));
      });
      return texts.join(" ").replace(/\s+/gu, " ").trim();
    }),
  );

const tablesOf = (blocks: readonly IRBlock[]): string[][][] => {
  const tables: string[][][] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "table") tables.push(cellTexts(block));
  });
  return tables;
};

/** The table of the page whose first cell starts with `title`. */
const tableTitled = (pages: readonly IRBlock[][], page: number, title: string): string[][] | undefined =>
  tablesOf(pages[page - 1] ?? []).find((rows) => rows[0]?.[0]?.startsWith(title) === true);

describe("18 (statistics annex): ruled tables whose borders run under part of the table", () => {
  let pages: IRBlock[][] = [];
  beforeAll(async () => {
    pages = (await extractPdf(new Uint8Array(readFileSync(join(here, "../../fixtures", FILE))))).pages;
  }, 120_000);

  // FAILS WITH (16/12/2026), each: undefined — the title rows and the columns came out as paragraphs (p16 « Nombre de
  // pages traitées Nombre de pages Nombre de demandes communiquées », « 832 404 5 »; p20 « … par la Loi 5 »; p27
  // « … non-substantielles 4 »), or the table without its title (p13, p14).
  it("p16, table 3.5: separators under the two title rows only are its columns", () => {
    expect(tableTitled(pages, 16, "3.5 Complexité")?.at(-1)).toEqual(["832", "404", "5"]);
  });

  it("p20, table 3.6: a label and its value are two cells", () => {
    expect(tableTitled(pages, 20, "3.6 Demandes fermées")?.at(2)).toEqual([
      "Nombre de demandes fermées dans les délais prévus par la Loi",
      "5",
    ]);
  });

  it("p27, table 11.2: a label and its value are two cells", () => {
    expect(tableTitled(pages, 27, "11.2 Atteintes")?.at(1)).toEqual([
      "Nombre d’atteintes à la vie privée non-substantielles",
      "4",
    ]);
  });

  it("p12, table 2.1 and p28, table 12.1: a sub-column's value leaves its label's cell", () => {
    // FAILS WITH (16/12/2026): « En suspens pour plus d'une période d'établissement de rapport 0 » in one cell.
    expect(tableTitled(pages, 12, "2.1 Nombre de demandes informelles")?.at(5)).toEqual([
      "En suspens pour plus d'une période d'établissement de rapport",
      "0",
    ]);
    expect(tableTitled(pages, 28, "12.1")?.at(6)).toEqual(["Autres", "$0"]);
  });

  it("p13, table 2.4: one table, its title row included", () => {
    const table = tableTitled(pages, 13, "2.4 Pages communiquées informellement");
    expect(table?.length).toBe(4);
    expect(table?.at(-1)).toEqual(["0", "0", "0", "0", "0", "0", "0", "0", "0", "0"]);
  });

  it("p14, table 3.1: its title and header rows stay in the table", () => {
    const table = tableTitled(pages, 14, "3.1 Disposition et délai de traitement");
    expect(table?.[1]).toEqual(["Disposition des demandes", "Délai de traitement"]);
    expect(table?.at(-1)?.[0]).toBe("Total");
  });
});
