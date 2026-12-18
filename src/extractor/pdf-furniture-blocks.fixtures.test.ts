/**
 * A running header or footer is published as plain text, its own paragraph: never an item of the list beside it, never
 * part of a body paragraph (the owner's review of 16/12/2026). Two real documents:
 *  - 16-assistant-virtuel (Word, French), page 10: a page that is mostly a list elects the items' margin as the body's,
 *    and the header at the left margin read as « indented » against it, so it opened the list;
 *  - 23-inca (Word, French), page 1: the footer « … soins 1 / 17 » was not recognised as furniture at all (its line text
 *    was read with the page number glued to the last word) and closed the table of contents as one more item.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "./pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures");

const textOf = (block: IRBlock): string =>
  block.kind === "paragraph" || block.kind === "heading" ? block.inlines.map((inline) => inline.text).join("") : "";

/** The texts of every paragraph found inside a list of the page. */
const listTexts = (blocks: readonly IRBlock[]): string[] => {
  const texts: string[] = [];
  for (const block of blocks)
    if (block.kind === "list")
      walkBlocks([block], (inner) => {
        if (inner.kind === "paragraph") texts.push(textOf(inner));
      });
  return texts;
};

const pageOf = async (file: string, page: number): Promise<IRBlock[]> =>
  (await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))))).pages[page - 1] ?? [];

describe("running headers and footers stay their own paragraph", () => {
  it("16-assistant-virtuel page 10: the running header is a top-level paragraph, not the list's first item", async () => {
    const blocks = await pageOf(
      "docx-heading-reel/16-2024-12-rapport-sur-la-methodologie-et-les-conclusions-etude-de-lexact-Word.pdf",
      10,
    );
    // FAILS WITH (16/12/2026): expected [ Array(1) ] to strictly equal [] — the header was the list's first item.
    expect(listTexts(blocks).filter((text) => text.startsWith("ASSISTANT VIRTUEL"))).toStrictEqual([]);
    expect(blocks.filter((block) => block.kind === "paragraph").map(textOf)).toContain(
      "ASSISTANT VIRTUEL FONDÉ SUR L’IA : ÉTUDE SUR L’EXACTITUDE (DÉCEMBRE 2024) Non classifié 10",
    );
    // Witness: the list itself stays.
    expect(listTexts(blocks).some((text) => text.startsWith("b. Cela aide aussi"))).toBe(true);
  }, 120_000);

  it("23-inca page 1: the running footer closes the page in its two pieces, not the table of contents' last item", async () => {
    const blocks = await pageOf("docx-heading-reel/23-inca-methodologie-donnees-cancerologie-10.2025-Word.pdf", 1);
    // FAILS WITH (16/12/2026): expected [ Array(1) ] to strictly equal [] — the footer was the contents' last item.
    expect(listTexts(blocks).filter((text) => text.startsWith("Data.gouv"))).toStrictEqual([]);
    // Two pieces side by side since 18/12/2026 (`./pdf-page-foot.ts`), as the page shows them: the page's last block.
    const foot: string[] = [];
    walkBlocks(blocks.slice(-1), (block) => {
      if (block.kind === "paragraph") foot.push(textOf(block));
    });
    expect(foot).toStrictEqual([
      "Data.gouv – Données sur l’activité en lien avec le cancer dans les établissements de soins",
      "1 / 17",
    ]);
  }, 120_000);
});
