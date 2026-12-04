/** The page columns on real pages (04/12/2026), each page drawn and looked at with the owner before its expectation was
 *  written. Positive witnesses: a dense two-column brochure. Negative ones: bordered tables, a form, a chart, an annual
 *  report page.
 *
 *  WRITTEN LIMITS, locked below as they are (a lock is not a correct behaviour: it makes a future change seen):
 *  1. Borderless tables read as columns: `15-Facture-Libelle-Valeur.pdf` p1 (4 lines),
 *     `17-Tableau-Sans-Bordure-Cellules-Longues.pdf` p1 (1 line), `11-Brochure-Deux-Colonnes.pdf` p1 (1 line, in an
 *     « Étape | Règle » block). The detector only SUSPECTS a table there (origin `alignment-no-borders`) and gives no
 *     region, so nothing is set aside. No criterion separates them from a real column page. Measured 04/12/2026: the
 *     pages of a festival booklet, true column pages, also carry `alignment-no-borders`, and 4 of its 5 pages a repeated
 *     second line rhythm. Discriminant not defined: no rule is written.
 *  2. A contents list read as a column: `47-GrandSoissons-Deliberations-2022-PDFium.pdf` p3 (1 line, titles | page
 *     numbers), until contents lists are recognised. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { detectPdfPageColumns, tableBoxes } from "./pdf-page-columns";
import { readPdfSource } from "./pdf-source";
import { detectPdfPageSignals, detectPdfTableGrids } from "./pdf-table-detector";

const here = dirname(fileURLToPath(import.meta.url));
const columnsOf = async (name: string) =>
  detectPdfPageColumns(new Uint8Array(readFileSync(join(here, "../../fixtures/pdf", name))));
const xs = (page: { columns: { x: number }[] } | undefined) => page?.columns.map((column) => Math.round(column.x));

describe("table regions as opaque blocks, on a real page", () => {
  it("the region of a bordered table sits on the table, out to its right border (`55` p30, « 6.1 »)", async () => {
    const bytes = new Uint8Array(readFileSync(join(here, "../../fixtures/pdf/55-PA-Annual-Report-2022-Word.pdf")));
    const source = await readPdfSource(bytes, { shouldKeepOperators: (_pageIndex, runs) => runs.length > 0 });
    const signals = await detectPdfPageSignals(bytes, source);
    const page = source.pages[29]!;
    const heading = page.runs.find((run) => run.text.startsWith("6.1 Reasons for extensions"))!;
    // The block right under the heading: the one that holds the table's first line of text.
    const firstLine = Math.max(
      ...page.runs.filter((run) => run.y < heading.y && run.text.trim() !== "").map((run) => run.y),
    );
    const block = tableBoxes(signals, 29).find((box) => box.yMin <= firstLine && box.yMax >= firstLine);
    // The table's drawn borders run from x = 30.8 to x = 581.1, from y = 58.3 to y = 126.0 (default user space).
    // Failure value: 371.4, the right border of the table at the TOP of the page.
    expect(block?.xMax).toBeGreaterThan(578);
    expect(block?.xMax).toBeLessThan(584);
    expect(block?.xMin).toBeLessThan(34);
    expect(block?.yMax).toBeLessThan(heading.y);
    expect(block?.yMin).toBeLessThan(62);
  });
});

describe("page columns on real pages", () => {
  it("a dense two-column brochure: one line in its gutter, under the introduction", async () => {
    const [page] = await columnsOf("16-Brochure-Dense.pdf");
    // Failure value: [] or several lines.
    expect(page?.columns).toHaveLength(1);
    expect(page!.columns[0]!.x).toBeGreaterThan(290);
    expect(page!.columns[0]!.x).toBeLessThan(315);
  });

  it("bordered tables of an annual report have no column (`55` p28, p30)", async () => {
    const pages = await columnsOf("55-PA-Annual-Report-2022-Word.pdf");
    expect(xs(pages[27])).toEqual([]);
    // Failure value: [402, 465, 525], three lines in the « 6.1 » table, when its region is set at another height.
    expect(xs(pages[29])).toEqual([]);
  });

  it("a prose page with a small coloured table has no column (`55` p10)", async () => {
    const pages = await columnsOf("55-PA-Annual-Report-2022-Word.pdf");
    expect(xs(pages[9])).toEqual([]);
  });

  it("a form and a chart page have no column (`49` p4, p9)", async () => {
    const pages = await columnsOf("49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf");
    expect(xs(pages[3])).toEqual([]);
    expect(xs(pages[8])).toEqual([]);
  });

  it("a bar chart page has no column (`dgf` p2)", async () => {
    const pages = await columnsOf("sauvages-revus/dgf-587c284cc386.pdf");
    expect(xs(pages[1])).toEqual([]);
  });
});

describe("written limits of the page columns, locked as they are", () => {
  const origins = async (name: string, pageIndex: number) =>
    (await detectPdfTableGrids(new Uint8Array(readFileSync(join(here, "../../fixtures/pdf", name)))))
      .filter((grid) => grid.pageIndex === pageIndex)
      .map((grid) => ({ origin: grid.origin, hasRegion: grid.grid !== undefined }));
  const suspectedOnly = [{ origin: "alignment-no-borders", hasRegion: false }];

  it("LIMIT: a borderless label / value invoice reads as four column lines (`15` p1)", async () => {
    const [page] = await columnsOf("15-Facture-Libelle-Valeur.pdf");
    expect(await origins("15-Facture-Libelle-Valeur.pdf", 0)).toEqual(suspectedOnly);
    // The right reading would be no line: a table, no column.
    expect(page?.columns).toHaveLength(4);
  });

  it("LIMIT: a borderless table with long cells reads as one column line (`17` p1)", async () => {
    const [page] = await columnsOf("17-Tableau-Sans-Bordure-Cellules-Longues.pdf");
    expect(await origins("17-Tableau-Sans-Bordure-Cellules-Longues.pdf", 0)).toEqual(suspectedOnly);
    // The right reading would be no line.
    expect(page?.columns).toHaveLength(1);
  });

  it("LIMIT: a borderless « Étape | Règle » block reads as one column line (`11` p1)", async () => {
    const [page] = await columnsOf("11-Brochure-Deux-Colonnes.pdf");
    expect(await origins("11-Brochure-Deux-Colonnes.pdf", 0)).toEqual(suspectedOnly);
    // The right reading would be no line.
    expect(page?.columns).toHaveLength(1);
  });

  it("LIMIT: a contents list reads as one column line, titles | page numbers (`47` p3)", async () => {
    const pages = await columnsOf("47-GrandSoissons-Deliberations-2022-PDFium.pdf");
    // The right reading would be no line.
    expect(pages[2]?.columns).toHaveLength(1);
  });
});
