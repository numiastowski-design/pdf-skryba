import { describe, expect, it } from "vitest";

import type { PdfTextRun } from "../extractor/pdf-source";
import { titleLines, zonesAroundTitles } from "./pdf-row-titles";

const run = (x: number, y: number, text: string, fontSize: number): PdfTextRun =>
  ({ x, y, width: text.length * 5, height: fontSize, text, fontSize }) as unknown as PdfTextRun;

// Report 05 p8, cut short: a table of figures at 10 pt, the next table's title at 11 pt between its rows.
const page = [
  run(56, 655, "Concessional", 10),
  run(255, 655, "8,508", 10),
  run(354, 655, "8,508", 10),
  run(56, 528, "Total", 10),
  run(250, 528, "$9,885", 10),
  run(54, 456.7, "Commercial and Sovereign Exposure by Industry and Country", 11),
  run(70, 391, "CEBA (various)", 10),
  run(360, 391, "8,508", 10),
];

describe("titleLines: a line in a larger font than every figure, with no figure, is a title", () => {
  it("finds the 11 pt title among 10 pt figures", () => {
    // Failure value: [] (the title read as a row of the table above).
    expect(titleLines(page)).toEqual([{ top: 456.7 + 0.78 * 11, bottom: 456.7 - 0.22 * 11 }]);
  });

  it("finds none when the line is set at the figures' size", () => {
    expect(titleLines(page.map((r) => ({ ...r, fontSize: 10 })))).toEqual([]);
  });

  it("finds none under three figures: no body to measure against", () => {
    expect(titleLines([run(56, 600, "Header", 12), run(200, 580, "12", 10), run(240, 580, "13", 10)])).toEqual([]);
  });

  it("a larger line holding a figure is no title (a total set larger)", () => {
    expect(titleLines([...page, run(56, 300, "Total 48,072", 11)])).toHaveLength(1);
  });
});

describe("zonesAroundTitles: the zone cut around its titles", () => {
  it("gives the part above and the part below, the title in neither", () => {
    const zone = { top: 700, bottom: 380, cuts: [210, 290], inner: [] };
    expect(zonesAroundTitles(zone, page)).toEqual([
      { top: 700, bottom: 456.7 + 0.78 * 11, cuts: [210, 290] },
      { top: 456.7 - 0.22 * 11, bottom: 380, cuts: [210, 290] },
    ]);
  });

  it("gives undefined when the zone holds no title", () => {
    expect(zonesAroundTitles({ top: 700, bottom: 380, cuts: [210] }, page.slice(0, 5))).toBeUndefined();
  });
});
