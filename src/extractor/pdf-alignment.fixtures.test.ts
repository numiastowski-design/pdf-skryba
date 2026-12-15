/** The alignment of paragraphs and headings, measured on a real page (`paragraphs/alignment.ts`, decided 15/12/2026):
 *  05-libya, a Word PDF whose title block is centred and whose body is justified, body text area x 56.7 → 397.0. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "./pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures");
const LIBYA = "diagrammes-reel/05-libya-qatar-org-structure-Word.pdf";

let read: ReturnType<typeof extractPdf> | undefined;
const pages = async (): Promise<IRBlock[][]> => {
  read ??= extractPdf(new Uint8Array(readFileSync(join(fixtures, LIBYA))));
  return (await read).pages;
};

/** Each paragraph or heading of a page: its text's opening, and its alignment (« left » when none is written). */
const alignments = (blocks: readonly IRBlock[]): [string, string][] =>
  blocks.flatMap((block): [string, string][] =>
    block.kind === "paragraph" || block.kind === "heading"
      ? [
          [
            block.inlines
              .map((inline) => inline.text)
              .join("")
              .slice(0, 24),
            block.align ?? "left",
          ],
        ]
      : [],
  );

describe("alignment measured on 05-libya (15/12/2026)", () => {
  it("page 1: author, affiliation, e-mail and page number are centred, the title, the abstract and the body left", async () => {
    // Failure value: every entry « left » (no alignment read). The one-line title starts at 57.7, within SAME_LINE_PT of
    // « ABSTRACT » (56.8): the family « single line at the text edge » leaves it left, an accepted consequence (owner,
    // 15/12/2026). Failure value for it: « center », as before the family.
    expect(alignments((await pages())[0] ?? [])).toEqual([
      ["A Comparison of An Educa", "left"],
      ["Hussin R. A. Elzawi", "center"],
      ["Faculty of Economics and", "center"],
      ["E-mail: helzawi@ogr.kast", "center"],
      ["ABSTRACT", "left"],
      ["The organizations create", "left"],
      ["This paper presents an e", "left"],
      ["Finally, the importance ", "left"],
      ["Keywords : Organizationa", "left"],
      ["1", "center"],
    ]);
  });

  it("page 2: only the page number is centred", async () => {
    const page = alignments((await pages())[1] ?? []);
    // Failure value: « left » for the page number.
    expect(page.at(-1)).toEqual(["2", "center"]);
    expect(page.slice(0, -1).filter(([, align]) => align !== "left")).toEqual([]);
  });
});
