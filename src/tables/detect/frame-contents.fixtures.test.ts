/** The grids inside a form's frame (`./frame-contents.ts`), replayed on their real page. Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

const text = (blocks: readonly IRBlock[]): string => {
  const texts: string[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "paragraph" || block.kind === "heading")
      texts.push(block.inlines.map((inline) => inline.text).join(""));
  });
  return texts.join(" ").replace(/\s+/gu, " ").trim();
};

describe("the grids inside a frame (sample_2653 p1)", () => {
  it("🔴 the bordered checklist inside the form's frame is a table of two columns", async () => {
    const { pages } = await extractPdf(
      new Uint8Array(readFileSync(join(fixtures, "pdf-crackedpdfs/sample_2653.injected.pdf"))),
    );
    const rows = (pages[0] ?? []).flatMap((block) =>
      block.kind === "table" ? [block.rows.map((row) => row.cells.map((cell) => text(cell.blocks)))] : [],
    );
    // FAILS WITH (17/12/2026): expected [] to deep equally contain [ Array(5) ] — the frame was published flat: « Task
    // Status », « I confirm that contact information is current. Pending ».
    expect(rows).toContainEqual([
      ["Task", "Status"],
      ["I confirm that contact information is current.", "Pending"],
      ["I will keep a copy for my records.", "Pending"],
      ["I understand the follow-up communication process.", "Pending"],
      ["I have completed all required fields.", "Pending"],
    ]);
  }, 120_000);
});
