/** A PICTURE ALONE ON ITS LINE KEEPS WHERE IT STANDS (owner, 17/12/2026), on a real document. NOT here: the rule on
 *  measured boxes (`./picture-alignment.test.ts`). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { IRBlock } from "doc-ir";
import { describe, expect, it } from "vitest";

import { extractPdf } from "../extractor/pdf";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(here, "../../fixtures", name)));

/** The alignment of every image block, at any depth, in reading order; `-` for none. */
const imageAligns = (blocks: readonly IRBlock[]): string[] =>
  blocks.flatMap((block): string[] => {
    switch (block.kind) {
      case "image":
        return [block.align ?? "-"];
      case "table":
        return block.rows.flatMap((row) => row.cells.flatMap((cell) => imageAligns(cell.blocks)));
      case "columns":
        return block.cells.flatMap(imageAligns);
      case "list":
        return block.items.flatMap(imageAligns);
      default:
        return [];
    }
  });

describe("the header logo of `10-lpc`, alone on its line at the right margin (17/12/2026)", () => {
  it("is set right on p1, p2 and p32, the page's only picture", async () => {
    const { pages } = await extractPdf(fixture("docx-reel/10-lpc-invitation-to-tender-Word.pdf"), "en", {
      firstPages: 32,
    });
    // Failure value: every logo left, as before the rule.
    // FAILS WITH (17/12/2026): AssertionError: expected [ [ '-' ], [ '-' ], [ '-' ] ] to deeply equal [ [ 'right' ], [ 'right' ], …(1) ]
    expect([0, 1, 31].map((index) => imageAligns(pages[index]!))).toEqual([["right"], ["right"], ["right"]]);
    expect(pages[0]![0]).toMatchObject({ kind: "image", align: "right" });
  });
});

describe("a screenshot set at a list's text indent in `01-osfi` (17/12/2026)", () => {
  it("is not centred: its left edge is the text's (family « single line at the text edge »)", async () => {
    const { pages } = await extractPdf(fixture("docx-reel/01-osfi-guide-portail-Word.pdf"), "fr", { firstPages: 8 });
    // The screenshots start 36 pt inside the text area, where the list items' text starts, and end 36 to 90 pt short of
    // its right edge:
    // the general rule alone read them centred. Failure value: « center ».
    // FAILS WITH (17/12/2026): AssertionError: expected [ [ 'center' ], [ 'center' ], …(2) ] to deeply equal [ [], [], [], [] ]
    expect([3, 5, 6, 7].map((index) => imageAligns(pages[index]!).filter((align) => align !== "-"))).toEqual([
      [],
      [],
      [],
      [],
    ]);
  });
});
