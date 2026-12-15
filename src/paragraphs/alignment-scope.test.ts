/** What keeps an alignment (`./alignment-scope.ts`): a table cell and a list item keep none, whatever their paragraphs
 *  measured. */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { withoutAlignmentInTablesAndLists } from "./alignment-scope";

const centred = (text: string): IRBlock => ({ kind: "paragraph", inlines: [{ text }], align: "center" });

describe("a table cell keeps no alignment", () => {
  it("strips the alignment of the blocks inside a table, at any depth, and keeps the others", () => {
    const blocks: IRBlock[] = [
      centred("title"),
      {
        kind: "table",
        rows: [
          {
            cells: [
              {
                blocks: [
                  { kind: "heading", level: 2, inlines: [{ text: "cell heading" }], align: "right" },
                  { kind: "list", ordered: false, items: [[centred("item")]] },
                ],
              },
            ],
          },
        ],
      },
      { kind: "columns", cells: [[centred("in a column")]] },
    ];
    // Failure value: the blocks unchanged, « right » and « center » still inside the table.
    expect(withoutAlignmentInTablesAndLists(blocks)).toEqual([
      centred("title"),
      {
        kind: "table",
        rows: [
          {
            cells: [
              {
                blocks: [
                  { kind: "heading", level: 2, inlines: [{ text: "cell heading" }] },
                  { kind: "list", ordered: false, items: [[{ kind: "paragraph", inlines: [{ text: "item" }] }]] },
                ],
              },
            ],
          },
        ],
      },
      { kind: "columns", cells: [[centred("in a column")]] },
    ]);
  });
});

describe("a list item keeps no alignment", () => {
  it("strips the alignment of every block inside a list, at any depth", () => {
    // An unmarked continuation pulled into an item (`lists/list.ts#collectOrderedPieces`): an indented one-line paragraph
    // ending at the right margin had measured « right ».
    const right: IRBlock = { kind: "paragraph", inlines: [{ text: "continued" }], align: "right" };
    const plain = (text: string): IRBlock => ({ kind: "paragraph", inlines: [{ text }] });
    const blocks: IRBlock[] = [
      { kind: "list", ordered: true, items: [[plain("1. first"), right]] },
      { kind: "columns", cells: [[{ kind: "list", ordered: false, items: [[centred("in a column")]] }]] },
    ];
    // Failure value: « right » and « center » still inside the lists.
    expect(withoutAlignmentInTablesAndLists(blocks)).toEqual([
      { kind: "list", ordered: true, items: [[plain("1. first"), plain("continued")]] },
      { kind: "columns", cells: [[{ kind: "list", ordered: false, items: [[plain("in a column")]] }]] },
    ]);
  });
});
