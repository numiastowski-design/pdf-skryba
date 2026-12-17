/** The line wraps of a table cell, replayed on real pages: a line the paper wrapped because the next word did not fit
 *  joins its neighbour like body text; a real break (a blank line, a bullet) stays. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";

type TableBlock = Extract<IRBlock, { kind: "table" }>;

const reel = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures/docx-heading-reel");

/** Each paragraph of a cell (list items included), its line breaks kept as `\n`. */
const cellParagraphTexts = (table: TableBlock, row: number, col: number): string[] => {
  const texts: string[] = [];
  walkBlocks(table.rows[row]?.cells[col]?.blocks ?? [], (block) => {
    if (block.kind === "paragraph") texts.push(block.inlines.map((inline) => inline.text).join(""));
  });
  return texts;
};

const tablesOfPage = async (file: string, page: number): Promise<TableBlock[]> => {
  const { pages } = await extractPdf(new Uint8Array(readFileSync(join(reel, file))), "en", { firstPages: page });
  const tables: TableBlock[] = [];
  walkBlocks(pages[page - 1] ?? [], (block) => {
    if (block.kind === "table") tables.push(block);
  });
  return tables;
};

describe("a cell's wrapped lines join like body text, its real breaks stay", () => {
  it("03-guide p4: a line that stops short of the cell's edge because the next word did not fit is a wrap", async () => {
    const [table] = await tablesOfPage("03-2025-12-08-guide-communications-toolkit-Word.pdf", 4);
    expect(cellParagraphTexts(table!, 3, 0)).toStrictEqual([
      "The decision to split PeopleSoft into two separate IT solutions for pay and HR introduced significant complexities.",
    ]);
    expect(cellParagraphTexts(table!, 4, 0)).toStrictEqual([
      "Processing costs increase dramatically if the IT systems are not ideally suited to performing GC HR and pay functions.",
    ]);
    expect(cellParagraphTexts(table!, 5, 0)).toStrictEqual([
      "Public Service and Procurement Canada (PSPC) is unable to manage efficiencies coherently or consistently for the entire HR and Pay program.",
    ]);
    expect(cellParagraphTexts(table!, 6, 1)).toStrictEqual([
      "Efficient decision making supported by modern governance, bringing together all stakeholders.",
    ]);
  }, 60_000);

  it("10-pco p7: wraps join, and the paragraphs a blank line separates stay separate", async () => {
    const tables = await tablesOfPage("10-pcoopengovernmentimplementationplan2015-19-Word.pdf", 7);
    const table = tables.find((candidate) => cellParagraphTexts(candidate, 0, 0)[0] === "Stakeholder(s)");
    expect(table).toBeDefined();
    expect(cellParagraphTexts(table!, 3, 1)).toStrictEqual([
      "Identify, describe (including validation of quality and bilingual metadata) and maintain data/information listed in inventories",
      "Assist creation of data/information inventories",
      "Assistance in developing, updating and maintaining data/information inventories and release plans",
      "Assess data/information eligibility for release, including removal of access restrictions",
      "Approve eligible data/information for release",
      "Assist with development of data/information release process",
    ]);
    expect(cellParagraphTexts(table!, 7, 1)).toStrictEqual([
      "Provides advice to CISD/IMST during PCO’s implementation of the directive, including assisting in the identification of any issues that should be addressed by TBS, and provides ongoing support to IMST and PCO secretariats in resolving legal issues related to the operation of the directive once implemented",
    ]);
  }, 60_000);

  it("02-policing p13-14: the bullets of a cell stay bullets, their wrapped lines join", async () => {
    const [table13] = await tablesOfPage("02-policing_ara_technical_report_2026_en-Word.pdf", 13);
    expect(cellParagraphTexts(table13!, 3, 2)).toStrictEqual([
      "Significant redesign of the Use of Force Report, including:",
      "collecting location, perception of age and gender, and other variables;",
      "improvements in automated data validations; and",
      "ability to collect perceived race for up to 99 individuals per report.",
    ]);
    expect(table13!.rows[3]!.cells[2]!.blocks.map((block) => block.kind)).toStrictEqual(["paragraph", "list"]);
    expect(cellParagraphTexts(table13!, 4, 2)).toStrictEqual([
      "Technical update to Version 2.0 to a) correctly transfer select data fields on CEW discharge cycles, and b) add front-end validation to the date field.",
    ]);
    const [table14] = await tablesOfPage("02-policing_ara_technical_report_2026_en-Word.pdf", 14);
    const row = table14!.rows.findIndex((_, index) => cellParagraphTexts(table14!, index, 0)[0] === "2.1");
    expect(cellParagraphTexts(table14!, row, 2)).toStrictEqual([
      "Minor revisions to the wording of some report questions to improve clarity of the Report (e.g., treatment required for injuries). Addition of some instructional help buttons. Some minimal report layout changes, repositioning of checkboxes and question answers.",
    ]);
  }, 60_000);

  it("06-sshrcs p66 and 10-lpc p22: two entries a paragraph's space apart stay apart, though the next word did not fit", async () => {
    // FAILED WITH (15/12/2026, room reading alone): « …Council for the Arts (CCA) Mitacs » and « Mark awarded Maximum
    // mark available (100) ».
    const partners = await tablesOfPage("06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf", 66);
    const texts = partners.flatMap((table) =>
      table.rows.flatMap((row, index) => row.cells.flatMap((_, col) => cellParagraphTexts(table, index, col))),
    );
    expect(texts.some((text) => text.includes("(CCA) Mitacs"))).toBe(false);
    expect(texts.some((text) => text.includes("(CCA)\nMitacs"))).toBe(true);
    const { pages } = await extractPdf(
      new Uint8Array(readFileSync(join(reel, "../docx-reel/10-lpc-invitation-to-tender-Word.pdf"))),
      "en",
      { firstPages: 22 },
    );
    const header: string[] = [];
    walkBlocks(pages[21] ?? [], (block) => {
      if (block.kind === "paragraph") header.push(block.inlines.map((inline) => inline.text).join(""));
    });
    expect(header).toContain("Mark awarded");
    expect(header).toContain("Maximum mark available (100)");
  }, 60_000);

  it("10-lpc p36, p37, p41: a filled line ending its paragraph is no wrap of the line a paragraph's space below (17/12/2026)", async () => {
    // FAILS WITH (17/12/2026, before `sitsAtThePitch` joined the fill's reading): AssertionError: beyond. We will:
    // expected true to be false — « …2029 and beyond. We will commission… », one sentence.
    const { pages } = await extractPdf(
      new Uint8Array(readFileSync(join(reel, "../docx-reel/10-lpc-invitation-to-tender-Word.pdf"))),
      "en",
      { firstPages: 41 },
    );
    const texts: string[] = [];
    for (const page of [36, 37, 41])
      walkBlocks(pages[page - 1] ?? [], (block) => {
        if (block.kind === "paragraph") texts.push(block.inlines.map((inline) => inline.text).join(""));
      });
    for (const glued of ["beyond. We will", "research. We are aware", "tenderer/s. An indicative"])
      expect(
        texts.some((text) => text.includes(glued)),
        glued,
      ).toBe(false);
    for (const opening of ["We will commission", "We are aware", "An indicative timeline"])
      expect(
        texts.some((text) => text.startsWith(opening) || text.includes(`\n${opening}`)),
        opening,
      ).toBe(true);
  }, 60_000);
});

describe("a sentence end followed by Word's space after a paragraph ends the cell's paragraph (17/12/2026)", () => {
  /** Every paragraph of a page, list items and cells included, line breaks as `\n`. */
  const pageParagraphs = async (page: number): Promise<string[]> => {
    const file = join(
      dirname(fileURLToPath(import.meta.url)),
      "../../../fixtures/pdf/48-Programme-Terminale-Spe-Word2010.pdf",
    );
    const { pages } = await extractPdf(new Uint8Array(readFileSync(file)), "fr", { firstPages: page });
    const texts: string[] = [];
    walkBlocks(pages[page - 1] ?? [], (block) => {
      if (block.kind === "paragraph") texts.push(block.inlines.map((inline) => inline.text).join(""));
    });
    return texts;
  };

  it("🔴 48-Programme p17 and p19: « Exprimer u(n) en fonction de u(0) et n. » and « …l’intelligence artificielle. » end their paragraphs", async () => {
    // « …u(0) et n. » then « Produire… » 14.76 pt lower, the cell's pitch 12.6 (0.20 em more); « …artificielle. » then
    // « Utiliser… » 17.52 pt lower, the pitch 14.52 (0.27 em more). The next words did not fit, so the room joined them.
    // FAILS WITH (17/12/2026): AssertionError: expected [ Array(1) ] to deeply equal [] — « Exprimer u(n) en fonction de u(0)
    // et n. Produire et interpréter … » one paragraph.
    const glued = (texts: readonly string[], end: string, next: string): string[] =>
      texts.filter((text) => text.replace(/[^\S\n]+/gu, " ").includes(`${end} ${next}`));
    expect(glued(await pageParagraphs(17), "u(0) et n.", "Produire")).toEqual([]);
    expect(glued(await pageParagraphs(19), "artificielle.", "Utiliser")).toEqual([]);
  }, 120_000);
});
