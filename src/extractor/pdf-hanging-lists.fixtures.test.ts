/**
 * Lists with a hanging indent, read on real Word PDFs (the owner's review of 15/12/2026): a marker set one tab before
 * its text, every wrapped line under the text, is a list, whatever the marker.
 *  - 04-nserc p15: arrow items « → » published as paragraphs opening on « → »;
 *  - 01-use-of-force p40: « 1. » and « 2. » at the body's left edge published as paragraphs « 1. Reports … ».
 * 04-nserc p10, the same arrow items read as a two-column table, is replayed with its family
 * (`tables/families/hanging-indent-list.ts`).
 * NOT here: the rules (`lists/list.test.ts`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "./pdf";

const reel = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/docx-heading-reel");

type ListBlock = Extract<IRBlock, { kind: "list" }>;

const pageOf = async (file: string, page: number): Promise<IRBlock[]> =>
  (await extractPdf(new Uint8Array(readFileSync(join(reel, file))))).pages[page - 1] ?? [];
const textOf = (blocks: readonly IRBlock[]): string =>
  blocks.map((block) => ("inlines" in block ? block.inlines.map((inline) => inline.text).join("") : "")).join(" ");
const listsOf = (blocks: readonly IRBlock[]): ListBlock[] =>
  blocks.filter((block): block is ListBlock => block.kind === "list");
const itemTexts = (list: ListBlock): string[] => list.items.map((item) => textOf(item).trim());

describe("hanging-indent lists of real Word PDFs (15/12/2026)", () => {
  it("04-nserc p15: the arrow items are two bulleted lists, the arrow gone as any bullet's", async () => {
    // FAILS WITH (15/12/2026): [] — seven then two paragraphs opening on « → ».
    const lists = listsOf(await pageOf("04-nserc-accessibility-plan-2022-english-Word.pdf", 15));
    expect(lists.map((list) => ({ ordered: list.ordered, items: list.items.length }))).toEqual([
      { ordered: false, items: 7 },
      { ordered: false, items: 2 },
    ]);
    expect(itemTexts(lists[0]!)[0]).toMatch(/^Implement hiring targets/u);
  }, 120_000);

  it("01-use-of-force p40: « 1. » and « 2. » are an ordered list of two items", async () => {
    // FAILS WITH (15/12/2026): one list only, the bulleted one above; « 1. Reports … » and « 2. Reports … » paragraphs.
    const lists = listsOf(await pageOf("01-use_of_force_technical_report_2020-2022_en-Word.pdf", 40));
    const ordered = lists.filter((list) => list.ordered);
    expect(ordered.map((list) => itemTexts(list).map((text) => text.slice(0, 30)))).toEqual([
      ["Reports with three or fewer in", "Reports with four or more indi"],
    ]);
    expect(ordered[0]!.start).toBeUndefined();
  }, 120_000);
});
