import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { withShortLeaders } from "./pdf-leader-dots";

const para = (...texts: string[]): IRBlock => ({ kind: "paragraph", inlines: texts.map((text) => ({ text })) });
const textOf = (block: IRBlock | undefined): string =>
  block !== undefined && "inlines" in block ? block.inlines.map((inline) => inline.text).join("") : "";

describe("withShortLeaders: the leader dots of a contents line become one ellipsis (owner, 14/12/2026)", () => {
  it("🔴 shortens a run of dots before the page number, across inlines", () => {
    // FAILS WITH: Cannot find module './pdf-leader-dots' — the dots were published as drawn, and wrapped on their own line.
    const [block] = withShortLeaders([para("I. Bases utilisées ", "...............................", "..2")]);
    expect(textOf(block)).toBe("I. Bases utilisées … 2");
  });

  it("keeps the marks of the title it shortens", () => {
    const [block] = withShortLeaders([
      { kind: "paragraph", inlines: [{ text: "III. Secteur MCO", marks: ["strong"] }, { text: " ........ 2" }] },
    ]);
    expect(block).toStrictEqual({
      kind: "paragraph",
      inlines: [{ text: "III. Secteur MCO", marks: ["strong"] }, { text: " … 2" }],
    });
  });

  it("reaches list items and table cells", () => {
    const [list] = withShortLeaders([{ kind: "list", ordered: false, items: [[para("a. Données .......... 12")]] }]);
    expect(list?.kind === "list" ? textOf(list.items[0]?.[0]) : "").toBe("a. Données … 12");
    const [table] = withShortLeaders([
      { kind: "table", rows: [{ cells: [{ blocks: [para("Annexe . . . . . . iv")] }] }] },
    ]);
    expect(table?.kind === "table" ? textOf(table.rows[0]?.cells[0]?.blocks[0]) : "").toBe("Annexe … iv");
  });

  it("leaves an ellipsis of three dots in prose, and a line without a page number", () => {
    const blocks = [para("We waited... 3"), para("Dots .......... and words")];
    expect(withShortLeaders(blocks)).toStrictEqual(blocks);
  });
});
