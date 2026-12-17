/** The specimens of the family « stat cards » (`./stat-cards.ts`), replayed on their real pages. Reads PDFs with our
 *  reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "../../extractor/pdf";
import { STAT_CARDS } from "./stat-cards";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

/** A block as a short outline: a paragraph its text (a line break kept: a card's wrapped lines are one sentence), a
 *  table its cards flag and its rows of cells. */
const outline = (block: IRBlock): unknown => {
  if (block.kind === "paragraph" || block.kind === "heading")
    return block.inlines
      .map((inline) => inline.text)
      .join("")
      .replace(/[^\S\n]+/gu, " ")
      .trim();
  if (block.kind === "table")
    return {
      cards: (block as { cards?: true }).cards,
      rows: block.rows.map((row) => row.cells.map((c) => c.blocks.map(outline))),
    };
  return block.kind;
};

describe("stat cards: each specimen is one table of cards, the cards in reading order", () => {
  for (const specimen of STAT_CARDS.specimens) {
    it(`${specimen.file} p${specimen.page}: ${specimen.cards.length} cards`, async () => {
      const bytes = new Uint8Array(readFileSync(join(fixtures, specimen.file)));
      const { pages } = await extractPdf(bytes, "en", { firstPages: specimen.page });
      const tables = (pages[specimen.page - 1] ?? []).map(outline).filter((block) => typeof block === "object");
      // FAILS WITH (17/12/2026, dgf p1): expected [] to deeply equal [ { cards: true, rows: [ …(2) ] } ] — the six
      // cards came out as two paragraphs, the three panels of a row read line by line across each other.
      // Then, the panels read against their drawn edge: « mail, déposé par un tiers\ndepuis 2024 … », three of the six
      // sentences kept a break where the line had only wrapped (`render/card-grid.ts#textRightOf`).
      expect(tables).toEqual([
        {
          cards: true,
          rows: Array.from({ length: specimen.cards.length / specimen.columns }, (_, row) =>
            specimen.cards.slice(row * specimen.columns, (row + 1) * specimen.columns),
          ),
        },
      ]);
    });
  }
});
