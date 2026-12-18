/** 55-PA p31 (owner, 18/12/2026): the row « 31 days or greater » has seven cells painted black, each holding a black
 *  « 0 » no reader of the page sees. They are published empty, and the zeros are no lost words. */
import { readFileSync } from "node:fs";

import type { IRBlock } from "doc-ir";
import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";

const textOf = (block: IRBlock): string =>
  block.kind === "paragraph" || block.kind === "heading" ? block.inlines.map((inline) => inline.text).join("") : "";

describe("55-PA p31: the blacked-out cells of « 6.2 Length of extensions »", () => {
  it("are published empty, the cell left white keeps its zero, the table stays a table", async () => {
    const bytes = new Uint8Array(
      readFileSync(new URL("../../fixtures/pdf/55-PA-Annual-Report-2022-Word.pdf", import.meta.url)),
    );
    const result = await extractPdf(bytes);
    const rows = result.pages[30]!.flatMap((block) => (block.kind === "table" ? block.rows : [])).map((row) =>
      row.cells.map((cell) => cell.blocks.map(textOf).join(" ")),
    );
    // FAILS WITH: ["31 days or greater", "0", "0", "0", "0", "0", "0", "0", "0"]; with the zeros hidden and nothing else
    // done, no such row at all: the table came out as a picture.
    expect(rows.find((row) => row[0] === "31 days or greater")).toEqual([
      "31 days or greater",
      ...Array.from({ length: 7 }, () => ""),
      "0",
    ]);
    expect(rows.find((row) => row[0] === "16 to 30 days")).toEqual([
      "16 to 30 days",
      "1",
      "28",
      "5,229",
      "0",
      "0",
      "0",
      "0",
      "0",
    ]);
    // The conservation reference never reads a glyph no viewer shows, so nothing is said lost.
    const zeros = result.textSource.runs[30]!.filter((run) => run.text.trim() === "0").length;
    // FAILS WITH: 67.
    expect(zeros).toBe(60);
    expect(rows.flat().filter((text) => text === "0").length).toBe(zeros);
    expect(result.notices ?? []).toEqual([]);
  }, 60_000);
});
