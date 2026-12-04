/** The page columns on real pages (04/12/2026), each page drawn and looked at with the owner before its expectation was
 *  written. Positive witnesses: a dense two-column brochure. Negative ones: bordered tables, a form, a chart, an annual
 *  report page. Pages kept out on purpose, as written limits: a contents list (`47` p3, read as a column titles | page
 *  numbers until contents lists are recognised), a borderless table the detector suspects without a grid (`15`, `17`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { detectPdfPageColumns } from "./pdf-page-columns";

const here = dirname(fileURLToPath(import.meta.url));
const columnsOf = async (name: string) =>
  detectPdfPageColumns(new Uint8Array(readFileSync(join(here, "../../fixtures/pdf", name))));
const xs = (page: { columns: { x: number }[] } | undefined) => page?.columns.map((column) => Math.round(column.x));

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
    // Failure value: three lines in the « 6.1 » table, whose region the detector stops short of its right border.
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
