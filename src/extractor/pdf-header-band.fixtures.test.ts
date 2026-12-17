/**
 * A RUNNING TITLE ALONE AT THE TOP OF A PAGE MAKES NO COLUMN, AND A HIGHLIGHT MAKES NO CELL (the owner's decision of
 * 17/12/2026 on `282-dsfa-hos-vorlage-v1-0-Word.pdf`, a German template). Page 1: the running title on its own line,
 * then the letterhead in two cells (the logo | the department and its head), then the drawn box « DSFA [Thema/System] |
 * Version 1.0 » as a table of its own. Page 5: the running title on its own line, then the caption as one paragraph,
 * then the table.
 * NOT here: the rules (`columns/column-starts.ts`, `columns/column-discriminant.ts#cutAlongInkedEdges`,
 * `tables/detect/intersection-cells.ts#isBoxesInVoidsRegion`, `./pdf-picture-zones.ts`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { extractPdf } from "./pdf";

const here = dirname(fileURLToPath(import.meta.url));
const FILE = join(here, "../../fixtures/pdf-corpus-cases/282-dsfa-hos-vorlage-v1-0-Word.pdf");

/** A block as a short outline: a paragraph or heading its text, a table its rows of cells, an image « image ». */
const outline = (block: IRBlock): unknown => {
  if (block.kind === "paragraph" || block.kind === "heading")
    return block.inlines
      .map((inline) => inline.text)
      .join("")
      .replace(/\s+/gu, " ")
      .trim();
  if (block.kind === "table") return block.rows.map((row) => row.cells.map((cell) => cell.blocks.map(outline)));
  return block.kind;
};

describe("282-dsfa: the running title on its own line, the letterhead, the drawn box (owner, 17/12/2026)", () => {
  it("page 1: title, then [logo | department], then the box as its own one-row table", async () => {
    const { pages } = await extractPdf(new Uint8Array(readFileSync(FILE)), "de", { firstPages: 1 });
    // FAILS WITH (17/12/2026): expected [ …(3) ] to deeply equal [ 'DSFA [THEMA/SYSTEM]', …(2) ] — one table of two
    // cells, [image, « DSFA [Thema/System] »] | [« DSFA [THEMA/SYSTEM] », « [Abteilung] », « Leitung: … », « Version
    // 1.0 »]: the page column cut at 347 pt ran from the running title down through the box, which no detector kept
    // (a highlight in its left cell).
    expect(pages[0]!.slice(0, 3).map(outline)).toEqual([
      "DSFA [THEMA/SYSTEM]",
      [[["image"], ["[Abteilung]", "Leitung: [Herr/Frau Leitung]"]]],
      [[["DSFA [Thema/System]"], ["Version 1.0"]]],
    ]);
  });

  it("page 5: title, then the caption as one paragraph, then the table", async () => {
    const { pages } = await extractPdf(new Uint8Array(readFileSync(FILE)), "de", { firstPages: 5 });
    // FAILS WITH (17/12/2026): expected [ 'columns', …(1) ] to deeply equal [ 'DSFA [THEMA/SYSTEM]', …(1) ] — a
    // columns block, « Tabelle 2 Schutzbedarfsdarstellung für die » | « DSFA [THEMA/SYSTEM] », « [Daten in 3.1. …] »:
    // the highlight's left edge (211.7 pt) taken for a painted cell edge.
    const [title, caption, table] = pages[4]!.map(outline);
    expect([title, caption]).toEqual([
      "DSFA [THEMA/SYSTEM]",
      "Tabelle 2 Schutzbedarfsdarstellung für die [Daten in 3.1. beschrieben, ggfs. werden verschiedene Datenarten beschrieben]",
    ]);
    expect((table as unknown[][])[0]).toEqual([["Gewährleistungsziel"], ["Schutzbedarfsklasse"], ["Begründung"]]);
  });
});
