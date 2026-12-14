/** The page columns on real pages (04/12/2026), each page drawn and looked at with the owner before its expectation was
 *  written. Positive witnesses: a dense two-column brochure. Negative ones: bordered tables, a form, a chart, an annual
 *  report page.
 *
 *  ACCEPTED, looked at and chosen by the owner on 04/12/2026: borderless tables and a contents list read as columns —
 *  `15-Facture-Libelle-Valeur.pdf` p1 (3 lines: labels | values, price columns; the header blocks above stay full width since a line goes on where one side is blank), `17-Tableau-Sans-Bordure-Cellules-
 *  Longues.pdf` p1 (1 line), `11-Brochure-Deux-Colonnes.pdf` p1 (1 line, an « Étape | Règle » block),
 *  `47-GrandSoissons-Deliberations-2022-PDFium.pdf` p3 (1 line, titles | page numbers; replaced on 06/12/2026 by lines,
 *  its test below). The detector only suspects a
 *  table there (`alignment-no-borders`, no region) and no criterion separates them from a real column page (a festival
 *  booklet carries the same signals). Known price: a cell that wraps shifts the facing values; a narrow screen stacks
 *  the cells. Tried then dropped: a contents-list zone (a line ending in a page number, three in a row), one rule less. */
import { readFileSync } from "node:fs";
import { readDetectorSource, PAGE_SIGNAL_RULES } from "../extractor/pdf-open";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { MAX_COLUMN_WORK } from "./page-columns";
import { declaredZones, tableBoxes } from "./pdf-page-columns";
import { detectPdfPageColumns } from "./pdf-page-columns.test.support";
import { readPdfSource } from "../extractor/pdf-read";
import { detectPdfTableGrids } from "../extractor/pdf-open";
import { detectPdfPageSignals } from "../tables";

const here = dirname(fileURLToPath(import.meta.url));
const columnsOf = async (name: string) =>
  detectPdfPageColumns(new Uint8Array(readFileSync(join(here, "../../fixtures/pdf", name))));
const xs = (page: { columns: { x: number }[] } | undefined) => page?.columns.map((column) => Math.round(column.x));

describe("table regions as opaque blocks, on a real page", () => {
  it("the region of a bordered table sits on the table, out to its right border (`55` p30, « 6.1 »)", async () => {
    const bytes = new Uint8Array(readFileSync(join(here, "../../fixtures/pdf/55-PA-Annual-Report-2022-Word.pdf")));
    const source = await readPdfSource(bytes, { shouldKeepOperators: (_pageIndex, runs) => runs.length > 0 });
    const signals = await detectPdfPageSignals(PAGE_SIGNAL_RULES, source);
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

  // 06/12/2026, looked at with the owner: the pieces of one text line, a space between them or none, are one line; a
  // column never passes between two words of a line.
  it("justified prose has no column between the words of a line (`11-pmogo` p6, « livrables␣qui », « d’obtenir »)", async () => {
    const pages = await columnsOf("../docx-heading-reel/11-pmogo-cra-2015-Word.pdf");
    // Failure value: [462], a line through the space run « ␣ » (460.8-463.3) and the touching runs « d » | « ’ ».
    expect(xs(pages[5])).toEqual([]);
  });

  it("a bulleted list has no column between a bold lead and its text (`01-use` p69, « 27 per cent␣for »)", async () => {
    const pages = await columnsOf("../docx-heading-reel/01-use_of_force_technical_report_2020-2022_en-Word.pdf");
    // Failure value: [173], a line through the space after each bold lead.
    expect(xs(pages[68])).toEqual([]);
  });

  it("a bulleted list line has no column inside a number (`14-policing` p75, « 78,4 »)", async () => {
    const pages = await columnsOf("../docx-heading-reel/14-policing_ara_technical_report_2026_fr-Word.pdf");
    // Failure value: [196, 236], two lines through « 78,4 pour cent ».
    expect(xs(pages[74])).toEqual([]);
  });

  it("a bar chart page has no column (`dgf` p2)", async () => {
    const pages = await columnsOf("sauvages-revus/dgf-587c284cc386.pdf");
    expect(xs(pages[1])).toEqual([]);
  });
});

describe("borderless tables and contents lists read as columns, as chosen", () => {
  const origins = async (name: string, pageIndex: number) =>
    (await detectPdfTableGrids(new Uint8Array(readFileSync(join(here, "../../fixtures/pdf", name)))))
      .filter((grid) => grid.pageIndex === pageIndex)
      .map((grid) => ({ origin: grid.origin, hasRegion: grid.grid !== undefined }));
  const suspectedOnly = [{ origin: "alignment-no-borders", hasRegion: false }];

  it("a borderless label / value invoice reads as four column lines (`15` p1)", async () => {
    const [page] = await columnsOf("15-Facture-Libelle-Valeur.pdf");
    expect(await origins("15-Facture-Libelle-Valeur.pdf", 0)).toEqual(suspectedOnly);
    // Failure value: [] (a rule that sets the suspected table aside, which the owner declined). Four since 14/12/2026:
    // the title « FACTURE », a lone heading, no longer carries the address block's line down to the table's (the
    // published page unchanged).
    expect(page?.columns).toHaveLength(4);
  });

  it("a borderless table with long cells reads as one column line (`17` p1)", async () => {
    const [page] = await columnsOf("17-Tableau-Sans-Bordure-Cellules-Longues.pdf");
    expect(await origins("17-Tableau-Sans-Bordure-Cellules-Longues.pdf", 0)).toEqual(suspectedOnly);
    // Failure value: [] (the table or contents list set aside, which the owner declined).
    expect(page?.columns).toHaveLength(1);
  });

  it("a borderless « Étape | Règle » block reads as one column line (`11` p1)", async () => {
    const [page] = await columnsOf("11-Brochure-Deux-Colonnes.pdf");
    expect(await origins("11-Brochure-Deux-Colonnes.pdf", 0)).toEqual(suspectedOnly);
    // Failure value: [] (the table or contents list set aside, which the owner declined).
    expect(page?.columns).toHaveLength(1);
  });

  it("a contents list with a white between titles and page numbers has its column (`47` p3)", async () => {
    // 07/12/2026, the owner's word: the page writes no space at all; 33.5 pt (3.7 em) of white part the longest title
    // (462.9) from the numbers (496.4). The « one line » of 06/12 came from joints built backwards (baselines 628.1 and
    // 628.0999999999999 sorted « P.4 » before « ARTICLE 3 »). The column then makes the contents table
    // (`pdf-contents-rows.ts`). Failure value: [] (no column, the backward joints of 4.3.0).
    const pages = await columnsOf("47-GrandSoissons-Deliberations-2022-PDFium.pdf");
    const [line] = pages[2]?.columns ?? [];
    expect(pages[2]?.columns).toHaveLength(1);
    expect(line!.x).toBeGreaterThan(462.9);
    expect(line!.x).toBeLessThan(496.4);
  });

  it("a row of logos keeps the line between two that touch (`31-Guide` p1, Eau Seine | Loire-Bretagne at x = 272)", async () => {
    // 07/12/2026: the two images meet at 272, a 4 pt white once each loses its 2 pt; no text stands beside them. Failure
    // value: [144, 366, 444] (the half em asked of the seam: the two logos in one cell, Loire-Bretagne first).
    const pages = await columnsOf("31-Guide-Demarche-AAP-LibreOffice.pdf");
    expect(xs(pages[0])).toEqual([144, 272, 366, 444]);
  });
});

describe("production keeps no visible marks (code review, 04/12/2026)", () => {
  it("page signals asked without the option hold no mark; asked with it, they do", async () => {
    const bytes = new Uint8Array(readFileSync(join(here, "../../fixtures/pdf/55-PA-Annual-Report-2022-Word.pdf")));
    // Failure value: marks kept for every page of every document, read by nothing in production.
    expect((await detectPdfPageSignals(PAGE_SIGNAL_RULES, await readDetectorSource(bytes))).visibleByPage.size).toBe(0);
    expect(
      (await detectPdfPageSignals(PAGE_SIGNAL_RULES, await readDetectorSource(bytes), undefined, true)).visibleByPage
        .size,
    ).toBeGreaterThan(0);
  });
});

describe("the work bound leaves real pages far below it (counter-review, 04/12/2026)", () => {
  it("the densest page of an annual report spends under a tenth of the bound", async () => {
    const pages = await columnsOf("55-PA-Annual-Report-2022-Word.pdf");
    const spent = pages.map((page) => page.work ?? 0);
    // Failure value: a page past MAX_COLUMN_WORK / 10 (measured 336 541 on page 26, the bound is 20 000 000).
    expect(Math.max(...spent)).toBeLessThan(MAX_COLUMN_WORK / 10);
  });
});

describe("declared zones: a zone is cut where the set of lines changes (04/12/2026, invoice 15)", () => {
  it("a long line beside two shorter ones gives two zones, never the short lines cutting the long line's whole height", () => {
    const zones = declaredZones(
      [
        { x: 258, top: 791, bottom: 416 },
        { x: 378, top: 702, bottom: 416 },
        { x: 473, top: 702, bottom: 416 },
      ],
      () => true,
    );
    // Failure value: one zone 416-791 cut at 258, 378 and 473 (the client block above split by 378).
    expect(zones).toEqual([
      { top: 791, bottom: 702, cuts: [258] },
      { top: 702, bottom: 416, cuts: [258, 378, 473] },
    ]);
  });
});
