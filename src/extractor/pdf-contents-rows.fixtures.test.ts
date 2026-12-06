/**
 * A TABLE OF CONTENTS IS ONE TABLE ROW PER ENTRY, title | page number (decision of 06/12/2026, option B of the drawings
 * `draw-ab.png`): on real documents, a contents list the page columns read as two columns (titles | numbers) no longer
 * piles every number into one cell, away from its title.
 * NOT here: the column detection (`pdf-page-columns.fixtures.test.ts`), the rule itself (`pdf-contents-rows.ts`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import type { IRTable } from "doc-ir/internal";
import { extractPdf } from "./pdf";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(here, "../../fixtures", name)));

const textOf = (b: IRBlock): string =>
  b.kind === "paragraph" || b.kind === "heading"
    ? b.inlines
        .map((i) => i.text)
        .join("")
        .trim()
    : "";
/** The rows of the first table of the page, each as its cells' texts. */
const rowsOf = (page: readonly IRBlock[]): string[][] => {
  const table = page.find((b): b is IRTable => b.kind === "table");
  return (table?.rows ?? []).map((row) => row.cells.map((cell) => cell.blocks.map(textOf).join(" ").trim()));
};

describe("a contents list is one table row per entry", () => {
  it("02-jvmalin p2: 26 rows, each title facing its page number", async () => {
    const { pages } = await extractPdf(fixture("docx-reel/02-jvmalin-guide-api-Word.pdf"), "fr", { firstPages: 4 });
    const rows = rowsOf(pages[1]!);
    // Failure value (4.2.0): ONE row of two cells, every title in the left one, « 5 5 5 5 5 5 5 6 … 8 » in the right one.
    expect(rows).toHaveLength(26);
    expect(rows[0]).toEqual(["Objectif", "5"]);
    expect(rows[6]).toEqual(["Endpoint", "5"]);
    expect(rows[7]).toEqual(["Description", "6"]);
    expect(rows[25]).toEqual(["Endpoint", "8"]);
    // The running header and the title stay above the table, the page number below it: nothing is lost.
    const flat = pages[1]!.filter((b) => b.kind !== "table").map(textOf);
    expect(flat).toContain("SOMMAIRE");
    expect(flat).toContain("2");
  });

  it("47-GrandSoissons p3: 22 rows, « ARTICLE n TITLE » facing « P.n »", async () => {
    const { pages } = await extractPdf(fixture("pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf"), "fr", {
      firstPages: 3,
    });
    const rows = rowsOf(pages[2]!);
    // Failure value (4.2.0): one row, the 22 titles in one cell, the 22 « P.n » piled in the other.
    expect(rows).toHaveLength(22);
    expect(rows[0]).toEqual(["ARTICLE 1 OBJET DU PRÊT", "P.4"]);
    expect(rows[5]).toEqual(["ARTICLE 6 CONDITIONS DE PRISE D’EFFET ET DATE LIMITE DE VALIDITÉ DU CONTRAT", "P.8"]);
    expect(rows[21]).toEqual(["ARTICLE 22 ÉLECTION DE DOMICILE ET ATTRIBUTION DE COMPÉTENCE", "P.21"]);
    // The logo over the contents list stays over the table. Failure value: in the cell of « ARTICLE 1 ».
    const table = pages[2]!.find((b): b is IRTable => b.kind === "table")!;
    expect(table.rows[0]!.cells[0]!.blocks.map((b) => b.kind)).toEqual(["paragraph"]);
    expect(pages[2]!.indexOf(table)).toBeGreaterThan(pages[2]!.findIndex((b) => b.kind === "image"));
  });
});
