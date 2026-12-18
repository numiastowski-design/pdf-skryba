/**
 * The pictograms of a real Word report's tables (`06-sshrcs`, 16/12/2026): a money bag before « Value: », a calendar
 * before « Duration: », pictures 67×67 px drawn 22 pt tall in the table's first column. Before this date the cell was
 * built from glyphs alone and both were dropped unseen. The rule: `tables/render/cell-markers.ts`.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import type { Inline, IRBlock } from "doc-ir";

import { extractPdf } from "./pdf";

const here = dirname(fileURLToPath(import.meta.url));
const FILE =
  "../../fixtures/docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf";

/** The first paragraph's inlines of each first-column cell of the page's tables. */
const firstColumnInlines = (blocks: readonly IRBlock[]): Inline[][] =>
  blocks.flatMap((block) =>
    block.kind === "table"
      ? block.rows.map((row) => {
          const first = row.cells[0]?.blocks[0];
          return first?.kind === "paragraph" ? first.inlines : [];
        })
      : [],
  );

/** PNG colour types 4 (grey + alpha) and 6 (RGB + alpha) carry transparency. */
const hasAlpha = (png: Uint8Array): boolean => png[25] === 4 || png[25] === 6;

describe("06-sshrcs p22: the pictograms of the first column open their cells", () => {
  it("a money bag before « Value: », a calendar before « Duration: », both with their transparency", async () => {
    const result = await extractPdf(new Uint8Array(readFileSync(join(here, FILE))));
    const cells = firstColumnInlines(result.pages[21]!);
    const [value, duration] = cells;
    // FAILS WITH (16/12/2026): AssertionError: expected undefined to be defined
    expect(value?.[0]?.image).toBeDefined();
    expect(value?.slice(1).map((inline) => inline.text.trim())).toEqual(["Value:"]);
    expect(duration?.[0]?.image).toBeDefined();
    expect(duration?.slice(1).map((inline) => inline.text.trim())).toEqual(["Duration:"]);
    // Two different pictures, each carried by the extraction with its soft mask.
    expect(value![0]!.image!.sha256).not.toBe(duration![0]!.image!.sha256);
    for (const ref of [value![0]!.image!, duration![0]!.image!]) {
      const image = result.images?.find((candidate) => candidate.sha256 === ref.sha256);
      expect(image?.mimeType).toBe("image/png");
      expect(hasAlpha(image!.bytes)).toBe(true);
    }
    // Witness: the other rows keep their label alone, and the page loses no picture.
    expect(cells[2]).toEqual([{ text: "Application deadline:" }]);
    expect(result.imageLossByPage.get(21)?.places ?? []).toEqual([]);
    // p28, its calendar painted twice, the second squeezed over the first: the document has no loss to announce.
    // FAILS WITH (18/12/2026): expected [ { kind: 'pdf-image-unread', …(4) } ] to deeply equal []
    expect(result.notices?.filter((notice) => notice.kind === "pdf-image-unread") ?? []).toEqual([]);
  }, 120_000);
});
