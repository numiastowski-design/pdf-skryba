/** The page columns on real pages (04/12/2026), each page drawn and looked at with the owner before its expectation was
 *  written. Positive witnesses: a dense two-column brochure. Negative ones: bordered tables, a form, a chart, an annual
 *  report page. Pages kept out on purpose, as written limits: a contents list (`47` p3, read as a column titles | page
 *  numbers until contents lists are recognised), a borderless table the detector suspects without a grid (`15`, `17`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { detectPdfPageColumns, tableBoxes } from "./pdf-page-columns";
import { readPdfSource } from "./pdf-source";
import { detectPdfPageSignals } from "./pdf-table-detector";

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
