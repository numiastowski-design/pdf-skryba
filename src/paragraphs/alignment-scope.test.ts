/** What keeps an alignment (`./alignment-scope.ts`): a table cell keeps none, whatever its paragraphs measured. */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { withoutAlignmentInTables } from "./alignment-scope";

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
    expect(withoutAlignmentInTables(blocks)).toEqual([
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
