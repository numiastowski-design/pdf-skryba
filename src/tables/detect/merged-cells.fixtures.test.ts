/**
 * The merged cells of a German DSFA template, read on the page (17/12/2026): a highlight's edge, Word's shading strips
 * and a doubled rail folded onto the strip's edge each cut or merged cells the PDF draws otherwise.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { IRBlock } from "doc-ir";
import { describe, expect, it } from "vitest";

import { extractPdf } from "../../extractor/pdf";

const here = dirname(fileURLToPath(import.meta.url));
const DSFA = join(here, "../../../fixtures/pdf-corpus-cases/282-dsfa-hos-vorlage-v1-0-Word.pdf");

type Table = Extract<IRBlock, { kind: "table" }>;
const tablesOf = (blocks: readonly IRBlock[]): Table[] =>
  blocks.filter((block): block is Table => block.kind === "table");
/** Every text of a value, joined by one space. */
const textOf = (value: unknown): string =>
  [...JSON.stringify(value).matchAll(/"text":"([^"]*)"/g)].map((match) => match[1]).join(" ");

describe("282-dsfa: merged cells as the page draws them", () => {
  it("p5, p9, p10", async () => {
    const pages = (await extractPdf(new Uint8Array(readFileSync(DSFA)), "de", { pageLimit: Infinity })).pages;

    // p5: « Begründung » spans its three rows, its text whole.
    // FAILS WITH (17/12/2026): expected undefined to be 3 // Object.is equality
    const begruendung = tablesOf(pages[4]!)[0]!.rows[1]!.cells[2]!;
    expect(begruendung.rowspan).toBe(3);
    expect(textOf(begruendung)).toContain("wie ist diese begründet?]");

    // p9: the risk matrix has its six rows, no empty row from a padding strip.
    const matrix = tablesOf(pages[8]!).find(
      (table) => textOf(table).includes("Eintrittswahrscheinlichkeit") && textOf(table).includes("Maximal"),
    )!;
    expect(matrix.rows).toHaveLength(6);

    // p10: « Auswirkung inkl. Begründung » and its value are two cells, never one across both columns.
    const row = tablesOf(pages[9]!)[1]!.rows.find((candidate) => textOf(candidate).includes("Auswirkung inkl."))!;
    expect(row.cells).toHaveLength(2);
    expect(textOf(row.cells[1])).toContain("Daten können eingesehen");
  }, 120_000);
});
