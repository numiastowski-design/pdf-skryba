/** The lists of a table cell, replayed on real pages (the owner's review of the 25 documents, 17/12/2026): « • » and
 *  « o » items, numbered clauses and flush bullets published as lists, not as characters. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { FLUSH_CELL_BULLETS } from "../families/flush-cell-bullets";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");
const MOJ = "docx-reel/07-moj-data-sharing-guidance-Word.pdf";
const LPC = "docx-reel/10-lpc-invitation-to-tender-Word.pdf";

const pageOf = async (file: string, page: number): Promise<IRBlock[]> => {
  const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))), "en", { firstPages: page });
  return pages[page - 1] ?? [];
};

const textOf = (blocks: readonly IRBlock[]): string =>
  blocks
    .map((block) => (block.kind === "paragraph" ? block.inlines.map((inline) => inline.text).join("") : ""))
    .join(" ");

/** Every list of the page, nested ones included, as its items' first paragraphs. */
const listsOf = (blocks: readonly IRBlock[]): { ordered: boolean; start?: number; items: string[] }[] => {
  const lists: { ordered: boolean; start?: number; items: string[] }[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind !== "list") return;
    lists.push({
      ordered: block.ordered,
      ...(block.start !== undefined ? { start: block.start } : {}),
      items: block.items.map(textOf),
    });
  });
  return lists;
};

/** Every paragraph of the page that still opens on a marker the cell lists read. */
const literalMarkers = (blocks: readonly IRBlock[]): string[] => {
  const found: string[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind !== "paragraph") return;
    for (const line of block.inlines
      .map((inline) => inline.text)
      .join("")
      .split("\n"))
      if (/^\s*(•|o\s)/u.test(line)) found.push(line.slice(0, 40));
  });
  return found;
};

describe("a cell's lists, on the specimen pages", () => {
  it("07-moj p12: the Brief Purpose cell's « o » items nest under « • B should consider: »", async () => {
    // FAILS WITH (17/12/2026): expected [] to deeply equal [ { ordered: false, …(1) }, …(1) ]
    const lists = listsOf(await pageOf(MOJ, 12));
    expect(lists).toEqual([
      { ordered: false, items: ["A is the organisation who is applying for the data", "B should consider: "] },
      {
        ordered: false,
        items: ["the relevant dataset(s) the requestor is applying for", "whether there is any linking involved"],
      },
    ]);
  });

  it("07-moj p13, p14, p19, p23: no « • » nor « o » left as characters in the cells", async () => {
    // FAILS WITH (17/12/2026): p13: expected [ …(13) ] to deeply equal []
    for (const page of [13, 14, 19, 23]) expect(literalMarkers(await pageOf(MOJ, page)), `p${page}`).toEqual([]);
  });

  it("07-moj p15: the Project Outputs cell holds two lists, 11 and 4 items", async () => {
    // FAILS WITH (17/12/2026): expected [] to deeply equal [ 11, 4 ]
    expect(listsOf(await pageOf(MOJ, 15)).map((list) => list.items.length)).toEqual([11, 4]);
  });

  it("10-lpc p26: the A02 cell's two flush « • » items are a list (family « flush cell bullets »)", async () => {
    // FAILS WITH (17/12/2026): expected [] to deeply equal [ 2 ]
    expect(listsOf(await pageOf(LPC, 26)).map((list) => list.items.length)).toEqual([2]);
  });

  it("10-lpc p31: the Form of Tender clauses 2.-5. are an ordered list from 2, « 1. » alone stays text", async () => {
    // FAILS WITH (17/12/2026): expected [] to deeply equal [ { ordered: true, start: 2 } ]
    const lists = listsOf(await pageOf(LPC, 31));
    expect(lists.map(({ ordered, start }) => ({ ordered, start }))).toEqual([{ ordered: true, start: 2 }]);
    expect(lists[0]!.items).toHaveLength(4);
  });

  it("10-lpc p33: the lone « • [Project title] » set a tab from its text is a one-item list", async () => {
    // FAILS WITH (17/12/2026): expected [] to deeply equal [ [ '[Project title]' ] ]
    expect(listsOf(await pageOf(LPC, 33)).map((list) => list.items)).toEqual([["[Project title]"]]);
  });

  it("the family « flush cell bullets » still makes its specimens' items", async () => {
    // FAILS WITH (17/12/2026): docx-reel/10-lpc-invitation-to-tender-Word.pdf p26: expected false to be true
    for (const specimen of FLUSH_CELL_BULLETS.specimens) {
      const items = listsOf(await pageOf(specimen.file, specimen.page)).flatMap((list) => list.items);
      expect(
        items.some((item) => item.startsWith(specimen.item)),
        `${specimen.file} p${specimen.page}`,
      ).toBe(true);
    }
  });
});
