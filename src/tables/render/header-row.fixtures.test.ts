/** The header row on real pages: a header where the page marks one, none where it does not
 *  (`./header-row-decision.ts`). Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";

type TableBlock = Extract<IRBlock, { kind: "table" }>;

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

const textOf = (blocks: readonly IRBlock[]): string => {
  const texts: string[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph" || block.kind === "heading")
      texts.push(block.inlines.map((inline) => inline.text).join(""));
  });
  return texts.join(" ").replace(/\s+/gu, " ").trim();
};

/** Each table of the page: the text of its first row, and how many of its rows carry a header cell. */
const headersOf = async (file: string, page: number): Promise<{ first: string; headerRows: number }[]> => {
  // Read up to the page only: the header decision is the table's own, and the long reports would outrun the timeout.
  const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))), "en", { firstPages: page });
  const tables: TableBlock[] = [];
  walkBlocks(pages[page - 1] ?? [], (block) => {
    if (block.kind === "table") tables.push(block);
  });
  return tables.map((table) => ({
    first: textOf(table.rows[0]?.cells.flatMap((cell) => cell.blocks) ?? []),
    headerRows: table.rows.filter((row) => row.cells.some((cell) => cell.header === true)).length,
  }));
};

const headerRowsOfTable = async (file: string, page: number, firstRowStart: string): Promise<number | undefined> =>
  (await headersOf(file, page)).find(({ first }) => first.startsWith(firstRowStart))?.headerRows;

const NSI = "docx-heading-reel/25-13-nsi-normene1921247a-Word.pdf";

describe("header row: only where the page marks one (16/12/2026)", () => {
  it.each([
    // FAILS WITH (16/12/2026): expected 1 to be +0 // Object.is equality — for every row of this table.
    [NSI, 6, "Langage SQL"],
    [NSI, 7, "Protocoles de routage."],
    [NSI, 8, "Paradigmes de programmation."],
    [NSI, 9, "Méthode « diviser pour régner »."],
    ["docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf", 59, "Latino-américaines"],
    ["docx-heading-reel/15-2025-12-08-guide-trousse-doutils-de-communication-Word.pdf", 12, "Carrefour"],
    ["docx-heading-reel/16-2024-12-rapport-sur-la-methodologie-et-les-conclusions-etude-de-lexact-Word.pdf", 15, "1."],
    ["docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf", 22, "Value:"],
    // FAILS WITH (17/12/2026): expected 1 to be +0 // Object.is equality — an empty label cell read as a crosstab corner.
    ["docx-reel/07-moj-data-sharing-guidance-Word.pdf", 12, "It may be that"],
    ["docx-reel/07-moj-data-sharing-guidance-Word.pdf", 14, "o sample size"],
  ])(
    "%s page %i: the table opening on « %s », a continued or unmarked first row, has no header",
    async (file, page, start) => {
      expect(await headerRowsOfTable(file, page, start)).toBe(0);
    },
    120_000,
  );

  it.each([
    // The page marks each of these first rows; the failure value is 0.
    [NSI, 6, "Contenus", 1], // bold over a regular body
    ["docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf", 59, "<12", 1], // an empty corner
    ["docx-heading-reel/19-pmogo-commission-des-liberations-conditionnelles-2015-Word.pdf", 12, "Référence", 1], // blue text
    ["docx-reel/10-lpc-invitation-to-tender-Word.pdf", 45, "Meeting/report", 1], // stroked, a fake bold
    // A table bold throughout cannot set its header apart: the decision abstains, the first row stays the header.
    [
      "docx-heading-reel/16-2024-12-rapport-sur-la-methodologie-et-les-conclusions-etude-de-lexact-Word.pdf",
      8,
      "Question",
      1,
    ],
    // FAILS WITH (16/12/2026): expected 7 to be 1 // Object.is equality — a merge read across every row.
    ["pdf/38-SOP-Video-Appraisals-Word365.pdf", 8, "Version", 1],
  ])(
    "%s page %i: the table opening on « %s » keeps %i header row(s)",
    async (file, page, start, rows) => {
      expect(await headerRowsOfTable(file, page, start)).toBe(rows);
    },
    120_000,
  );
});
