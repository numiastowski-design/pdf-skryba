/** The lists of the page body in the review of 17/12/2026, replayed on their real pages: a typed marker run
 *  (`../lists/typed-marker-run.ts`), a right-aligned roman numbering (`./pdf-line-breaks.ts#startsNewItem`) and a table of
 *  contents whose numbered entries are never an ordered list (`./pdf-paragraphs.ts#candidateOf`). Reads PDFs with our
 *  reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures");

interface Placed {
  text: string;
  /** 0 outside any list, 1 in a list… */
  depth: number;
  /** The kind of the innermost list holding it. */
  list?: "ordered" | "bullet";
  start?: number;
}

const placedOf = (blocks: readonly IRBlock[], depth = 0, list?: Omit<Placed, "text" | "depth">): Placed[] =>
  blocks.flatMap((block): Placed[] => {
    if (block.kind === "paragraph" || block.kind === "heading") {
      const text = block.inlines
        .map((inline) => inline.text)
        .join("")
        .replace(/\s+/gu, " ")
        .trim();
      return [{ text, depth, ...list }];
    }
    if (block.kind === "list") {
      const kind = block.ordered ? "ordered" : "bullet";
      return block.items.flatMap((item) =>
        placedOf(item, depth + 1, { list: kind, ...(block.start === undefined ? {} : { start: block.start }) }),
      );
    }
    // A cell's blocks count where they stand: the two columns of sample_8140 are read as a borderless table.
    if (block.kind === "table")
      return block.rows.flatMap((row) => row.cells.flatMap((cell) => placedOf(cell.blocks, depth, list)));
    return [];
  });

const pageOf = async (file: string, page: number): Promise<Placed[]> => {
  const result = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))), "en", { firstPages: page });
  return placedOf(result.pages[page - 1] ?? []);
};

/** Exactly one paragraph of the page opens on `start`, at `depth`, in a list of `list` when given. */
const expectOne = (placed: readonly Placed[], start: RegExp, depth: number, list?: Placed["list"]): void => {
  expect(
    placed.filter(
      (entry) => start.test(entry.text) && entry.depth === depth && (list === undefined || entry.list === list),
    ),
    `${start.source} at depth ${String(depth)} ${list ?? ""} in ${JSON.stringify(placed)}`,
  ).toHaveLength(1);
};

const LITERAL_TYPED_MARKER = /^(?:[•▪●] |\d{1,2}\. )/u;

describe("a typed marker run is a list (sample_6166, 4086, 8876, 8140, 17/12/2026)", () => {
  // FAILS WITH (17/12/2026), every case: « AssertionError: ^Review coverage at depth 1 bullet in [… » (and the like),
  // the item published at depth 0 as « • Review coverage… » / « 1. Compare… ».
  it("sample_6166: four « • » items at the body's margin", async () => {
    const placed = await pageOf("pdf-crackedpdfs/sample_6166.injected.pdf", 1);
    for (const start of [/^Review coverage/u, /^Confirm vendor/u, /^Finalize the next/u, /^Keep the summary/u])
      expectOne(placed, start, 1, "bullet");
    expect(placed.filter((entry) => LITERAL_TYPED_MARKER.test(entry.text))).toEqual([]);
  }, 120_000);

  it("sample_4086: three « • » items", async () => {
    const placed = await pageOf("pdf-crackedpdfs/sample_4086.injected.pdf", 1);
    for (const start of [/^Document unresolved/u, /^Share the updated/u, /^Keep the summary/u])
      expectOne(placed, start, 1, "bullet");
    expect(placed.filter((entry) => LITERAL_TYPED_MARKER.test(entry.text))).toEqual([]);
  }, 120_000);

  it("sample_8876: three « • » items and « 1. »-« 4. » as an ordered list from 1", async () => {
    const placed = await pageOf("pdf-crackedpdfs/sample_8876.injected.pdf", 1);
    for (const start of [/^Review the assigned material before class/u, /^Office hours are intended/u])
      expectOne(placed, start, 1, "bullet");
    for (const start of [/^Identify one claim/u, /^Describe one question/u, /^Summarize the most/u, /^List two terms/u])
      expectOne(placed, start, 1, "ordered");
    expect(placed.filter((entry) => LITERAL_TYPED_MARKER.test(entry.text))).toEqual([]);
  }, 120_000);
  it("sample_8140: the right column's « • » items and « 1. »-« 4. », wrapped lines flush", async () => {
    const placed = await pageOf("pdf-crackedpdfs/sample_8140.injected.pdf", 1);
    for (const start of [
      /^Responses may be concise.* lecture summary\.$/u,
      /^The goal of this handout is to support organized review rather than to introduce new material\.$/u,
      /^Bring a copy/u,
    ])
      expectOne(placed, start, 1, "bullet");
    for (const start of [
      /^Compare the main topic.*course\.$/u,
      /^Summarize the most/u,
      /^Identify one claim/u,
      /^Write a short/u,
    ])
      expectOne(placed, start, 1, "ordered");
    expect(placed.filter((entry) => LITERAL_TYPED_MARKER.test(entry.text))).toEqual([]);
  }, 120_000);
});

describe("a right-aligned roman numbering keeps one item a line (10-lpc p7, 17/12/2026)", () => {
  it("« v. » is an item of its own, not glued under « iv. »", async () => {
    const placed = await pageOf("docx-reel/10-lpc-invitation-to-tender-Word.pdf", 7);
    // FAILS WITH (17/12/2026): AssertionError: ^v\. Arrangements at depth 1 in [… « iv. Specification of
    // Requirements; v. Arrangements … » one item.
    expectOne(placed, /^v\. Arrangements for the receipt/u, 1);
    expectOne(placed, /^iv\. Specification of Requirements;$/u, 1);
  }, 120_000);
});

describe("a numbered contents entry is no ordered list item (08-ontario p2, 17/12/2026)", () => {
  it("« 1. Introduction … 3 » to « 3. » stay paragraphs with their numbers, like « 4. »", async () => {
    const placed = await pageOf("docx-reel/08-ontario-diu-annual-report-Word.pdf", 2);
    // FAILS WITH (17/12/2026): AssertionError: ^1\. Introduction at depth 0 in [… « Introduction … 3 » at depth 1 in
    // an ordered list, while « 4. DI Unit … » stayed a paragraph.
    for (const start of [/^1\. Introduction/u, /^2\. Executive summary/u, /^3\. 2024 Data/u, /^4\. DI Unit/u])
      expectOne(placed, start, 0);
    // Witness: the sub-entries keep the contents family's nesting (`./contents-depth.ts`).
    expectOne(placed, /^4\.1 Introduction/u, 1, "bullet");
  }, 120_000);
});

describe("a lone dash that repeats its page's list is an item (282-dsfa p4, 17/12/2026)", () => {
  it("« - [Beschreibung des Zwecks …] » sits in a list like the two « - » items above it", async () => {
    const placed = await pageOf("pdf-corpus-cases/282-dsfa-hos-vorlage-v1-0-Word.pdf", 4);
    // FAILS WITH (17/12/2026): AssertionError: ^\[Beschreibung des Zwecks at depth 1 bullet in [… « - [Beschreibung
    // des Zwecks der Datenverarbeitung] » at depth 0, its dash a character.
    expectOne(placed, /^\[Beschreibung des Zwecks/u, 1, "bullet");
    expectOne(placed, /^\[Hintergrund zum System/u, 1, "bullet");
  }, 120_000);
});
