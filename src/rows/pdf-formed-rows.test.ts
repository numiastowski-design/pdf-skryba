/** A rendered row of a zone without rules in the form of its zone (`./pdf-formed-rows.ts`): no table survives, except
 *  one with more cells a row than the zone has columns. Synthetic blocks only. */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { formedRow } from "./pdf-formed-rows";

const paragraph = (text: string): IRBlock => ({ kind: "paragraph", inlines: [{ text }] });
const tableOf = (...rows: string[][][]): IRBlock => ({
  kind: "table",
  rows: rows.map((cells) => ({ cells: cells.map((texts) => ({ blocks: texts.map(paragraph) })) })),
});

describe("formedRow: a rendered row in the form of its zone", () => {
  const row = tableOf([["2017"], ["Director", "North"]]);

  it("paragraphs: the cells' blocks in reading order, left then right", () => {
    expect(formedRow([row], "paragraphs", 2)).toEqual([paragraph("2017"), paragraph("Director"), paragraph("North")]);
  });

  it("paragraphs of a table of several rows: the left column, then the right one", () => {
    const items = tableOf([["1. Plan"], ["1. Build"]], [["2. Test"], ["2. Ship"]]);
    // Failure value: 1. Plan, 1. Build, 2. Test, 2. Ship (the two lists' items interleaved).
    expect(formedRow([items], "paragraphs", 2)).toEqual(["1. Plan", "2. Test", "1. Build", "2. Ship"].map(paragraph));
  });

  it("layouts: one section per row, a column per cell", () => {
    expect(formedRow([row], "layouts", 2)).toEqual([
      { kind: "columns", cells: [[paragraph("2017")], [paragraph("Director"), paragraph("North")]] },
    ]);
  });

  it("a title over the table: the title stays, the table takes the form", () => {
    const title: IRBlock = { kind: "heading", level: 3, inlines: [{ text: "Experience" }] };
    // Failure value: [heading, table] (the row as it was, a table in a zone without rules).
    expect(formedRow([title, row], "paragraphs", 2).map((block) => block.kind)).toEqual([
      "heading",
      "paragraph",
      "paragraph",
      "paragraph",
    ]);
  });

  it("a table with more cells a row than the zone has columns stays a table: we abstain", () => {
    const numbered = tableOf([["1."], ["Plan"], ["2017"]]);
    // Failure value: a layout of three columns in a zone of two.
    expect(formedRow([numbered], "layouts", 2)).toEqual([numbered]);
  });

  it("a row of empty cells makes no section", () => {
    const sparse = tableOf([["left"], ["right"]], [[], []]);
    expect(formedRow([sparse], "layouts", 2)).toHaveLength(1);
  });

  it("a row that is no table (a picture alone) stays as it is", () => {
    const picture = { kind: "image" } as unknown as IRBlock;
    expect(formedRow([picture], "layouts", 2)).toEqual([picture]);
  });
});
