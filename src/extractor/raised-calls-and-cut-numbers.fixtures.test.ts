/** The review of 18/12/2026, each case judged on the PDF page itself: a raised call torn in a table cell, a date or a
 *  range cut at its hyphen, a space the conservation check added after « m³ », and the typed « o » bullets declared as
 *  removed. The notes parted from their number: `superscript/families/`. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { textConservation, type IRBlock, type Inline } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "./pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures");
const RPQS = "pdf/49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf";
const PA = "pdf/55-PA-Annual-Report-2022-Word.pdf";
const SSHRCS = "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf";

const readings = new Map<string, ReturnType<typeof extractPdf>>();
const read = (file: string): ReturnType<typeof extractPdf> => {
  let reading = readings.get(file);
  if (reading === undefined) {
    reading = extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
    readings.set(file, reading);
  }
  return reading;
};

/** The inlines of every paragraph and heading of a page, in reading order. */
const inlinesOf = (blocks: readonly IRBlock[]): Inline[][] => {
  const found: Inline[][] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph" || block.kind === "heading") found.push(block.inlines);
  });
  return found;
};
const textOf = (inlines: readonly Inline[]): string => inlines.map((inline) => inline.text).join("");
const textsOf = (blocks: readonly IRBlock[]): string[] => inlinesOf(blocks).map(textOf);
const raisedOf = (inlines: readonly Inline[]): string[] =>
  inlines.filter((inline) => inline.marks?.includes("sup")).map((inline) => inline.text);

/** The check a caller runs on one page, with the reader's own source. */
const checkPage = async (file: string, page: number): Promise<ReturnType<typeof textConservation>> => {
  const { pages, textSource } = await read(file);
  return textConservation(
    textSource.runs,
    { blocks: textsOf(pages[page - 1]!) },
    {
      excludedPages: new Set(pages.map((_, index) => index).filter((index) => index !== page - 1)),
      deliberateRemovals: textSource.deliberateRemovalsByPage[page - 1] ?? [],
    },
  );
};

describe("a raised call of a cell moves whole", () => {
  it("49 p9: « Service de (2) », twice, the whole call raised", async () => {
    const { pages } = await read(RPQS);
    const cells = inlinesOf(pages[8]!).filter((inlines) => textOf(inlines).includes("Service de"));
    // FAILS WITH: [")\nService de (2", ")\nService de (2"]
    expect(cells.map((inlines) => textOf(inlines).trim())).toEqual(["Service de (2)", "Service de (2)"]);
    // The first is drawn half bold: two inlines, both raised.
    expect(cells.map((inlines) => raisedOf(inlines).join(""))).toEqual(["(2)", "(2)"]);
  });

  it("49 p11: « Abonnement (1) », then its second line", async () => {
    const { pages } = await read(RPQS);
    const cell = inlinesOf(pages[10]!).find((inlines) => /^\)?\s*Abonnement \(1/u.test(textOf(inlines)))!;
    // FAILS WITH: ")\nAbonnement (1\ny compris location du compteur"
    expect(textOf(cell)).toBe("Abonnement (1)\ny compris location du compteur");
    expect(raisedOf(cell)).toEqual(["(1)"]);
  });

  it("49 p6: the header « Débits nominaux » and its call under it, the call whole and raised", async () => {
    const { pages } = await read(RPQS);
    const cell = inlinesOf(pages[5]!).find((inlines) => textOf(inlines).includes("Débits nominaux"))!;
    // FAILS WITH: "Débits nominaux (1\n)"
    expect(textOf(cell).trim()).toBe("Débits nominaux (1)");
    expect(raisedOf(cell)).toEqual(["(1)"]);
  });
});

describe("a date or a range cut at its hyphen", () => {
  it("55 p7 and p10: « 2021-02-23 » and « 2021-2022 » without a space", async () => {
    const { pages } = await read(PA);
    const [seventh, tenth] = [textsOf(pages[6]!).join("\n"), textsOf(pages[9]!).join("\n")];
    // FAILS WITH: « … (Sources: ATIP Dashboard 2021-02- 23 and Key Stats… », « …closed in 2021- 2022 versus… »
    expect(seventh).not.toMatch(/\d- \d/u);
    expect(seventh).toContain("ATIP Dashboard 2021-02-23 and Key Stats February 2021). ".trim());
    expect(tenth).not.toMatch(/\d- \d/u);
    expect(tenth).toContain("pages closed in 2021-2022 versus 2 million pages received");
  });
});

describe("the text source of a raised run", () => {
  // The reader's structure writes « m³/an »; the source said « m3 » then « /an », two words, so the check called the
  // page glued and a caller repaired it with a space.
  // FAILS WITH (p5): [["m3", "/abonné"], ["m3", "/abonné"]]
  it.each([5, 12, 13, 15, 18])("49 p%i: « m³/… » is one word of the source, and nothing is glued", async (page) => {
    const verdict = await checkPage(RPQS, page);
    expect(verdict.respacings.map(({ sourceWords }) => sourceWords)).toEqual([]);
  });

  it("49 p26: « €/m³ pour » keeps its space", async () => {
    const { pages } = await read(RPQS);
    expect(textsOf(pages[25]!).join("\n")).toMatch(/0,0004 €\/m[3³] pour/u);
    expect((await checkPage(RPQS, 26)).respacings).toEqual([]);
  });
});

describe("the « o » bullets a list removes are declared", () => {
  it("06-sshrcs p76: three « o » items, three removals, no letter lost", async () => {
    const { textSource } = await read(SSHRCS);
    // FAILS WITH: [] , then lostLetters 3
    expect(textSource.deliberateRemovalsByPage[75]).toEqual(["o", "o", "o"]);
    expect((await checkPage(SSHRCS, 76)).lostLetters).toBe(0);
  });
});
