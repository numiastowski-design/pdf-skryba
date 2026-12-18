/**
 * Ruled tables read on their real page, where the painted rules say more than the grid held (18/12/2026): a column
 * whose strokes another table of the page pulled aside, a label spanning two ruled rows, a cell cut by its highlight.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { IRBlock } from "doc-ir";
import { describe, expect, it } from "vitest";

import { extractPdf } from "../../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

type Table = Extract<IRBlock, { kind: "table" }>;

const textOf = (value: unknown): string =>
  [...JSON.stringify(value).matchAll(/"text":"([^"]*)"/g)].map((match) => match[1]!.replaceAll("\\n", " ")).join(" ");

/** The last table of a page holding `needle`: each cell as « colspan x rowspan text ». */
async function cellsOf(file: string, page: number, needle: string): Promise<string[][]> {
  const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
  const tables = (pages[page - 1] ?? []).filter((block): block is Table => block.kind === "table");
  const found = tables.filter((table) => textOf(table).includes(needle)).at(-1);
  return (found?.rows ?? []).map((row) =>
    row.cells.map((cell) => `${cell.colspan ?? 1}x${cell.rowspan ?? 1} ${textOf(cell.blocks)}`.trim()),
  );
}

describe("ruled grids of real pages", () => {
  it("🔴 49-GrandSoissons p24: the inner column exists, its label spans the two rows beside it", async () => {
    // FAILS WITH (18/12/2026): the third row reads « 1x2 en capital Montant remboursé durant l’exercice en € en
    // intérêts | 1x1 | 1x1 »: the separator of two rows was refused, no word lying left of it in the lower one.
    expect(await cellsOf("pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf", 24, "en capital")).toStrictEqual([
      ["2x1", "1x1 Exercice 2020", "1x1 Exercice 2021"],
      ["2x1 Encours de la dette au 31 décembre N (montant restant dû en €)", "1x1 18 297,68", "1x1 15 310,95"],
      ["1x2 Montant remboursé durant l’exercice en €", "1x1 en capital", "1x1", "1x1"],
      ["1x1 en intérêts", "1x1", "1x1"],
    ]);
  });

  it("🔴 55-PA p27: table 3.2 has its six ruled columns", async () => {
    // FAILS WITH (18/12/2026): « 2x1 Number of Section Requests », « 2x1 0 22(1)(a)(i) »…: the strokes at 214.1 and
    // 214.6 were read at 217.1, the mean of three tables' separators, and no stroke was found there.
    expect(await cellsOf("pdf/55-PA-Annual-Report-2022-Word.pdf", 27, "22(1)(a)(i)")).toStrictEqual([
      [
        "1x1 Section",
        "1x1 Number of Requests",
        "1x1 Section",
        "1x1 Number of Requests",
        "1x1 Section",
        "1x1 Number of Requests",
      ],
      ["1x1 18(2)", "1x1 0", "1x1 22(1)(a)(i)", "1x1 297", "1x1 23(a)", "1x1 0"],
      ["1x1 19(1)(a)", "1x1 15", "1x1 22(1)(a)(ii)", "1x1 66", "1x1 23(b)", "1x1 0"],
      ["1x1 19(1)(b)", "1x1 5", "1x1 22(1)(a)(iii)", "1x1 12", "1x1 24(a)", "1x1 3"],
      ["1x1 19(1)(c)", "1x1 479", "1x1 22(1)(b)", "1x1 268", "1x1 24(b)", "1x1 146"],
    ]);
  });

  it("🔴 48-Programme p6: the highlight behind a paragraph does not cut its cell", async () => {
    // FAILS WITH (18/12/2026): expected 8 rows to have length 5: the white highlight of each line, as wide as its text,
    // gave three row boundaries (« … Ces grandeurs », « sont principalement… », « d’hygrométrie… », « la direction… »).
    const rows = await cellsOf("pdf/48-Programme-Terminale-Spe-Word2010.pdf", 6, "Un climat est défini");
    expect(rows).toHaveLength(5);
    expect(rows[4]).toHaveLength(2);
    expect(rows[4]![0]).toContain(
      "Ces grandeurs sont principalement la température, la pression, le degré d’hygrométrie",
    );
  });

  it("🔴 10-lpc p33: a highlighted cross-reference adds no row under its cell", async () => {
    // FAILS WITH (18/12/2026): expected [ 2, 2, +0, 2, 2 ] to not include +0
    const rows = await cellsOf("docx-reel/10-lpc-invitation-to-tender-Word.pdf", 33, "Identity of Controller");
    expect(rows.map((row) => row.length)).not.toContain(0);
    expect(rows[1]![0]).toMatch(/^1x1 Identity of Controller/u);
  });

  it("🔴 48-Programme p13: « Thème 3 » is a table, its filled title row on top", async () => {
    // FAILS WITH (18/12/2026): expected [] to have a length of 2 but got +0: the one-column rule published it flat.
    const rows = await cellsOf("pdf/48-Programme-Terminale-Spe-Word2010.pdf", 13, "Une histoire du vivant");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toStrictEqual(["1x1 Thème 3 : Une histoire du vivant"]);
    expect(rows[1]![0]).toMatch(/^1x1 La Terre est habitée .* mathématique comporte plusieurs$/u);
  });
});
