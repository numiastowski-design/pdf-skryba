/** `buildContentsRows` on synthetic lines: when the rule holds and when it abstains, and the order in which it asks for
 *  blocks (what stands above the table first, so a picture of that cell stays above it). Real pages:
 *  `pdf-contents-rows.fixtures.test.ts`. */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import type { IRTable } from "doc-ir/internal";
import { buildContentsRows } from "./pdf-contents-rows";
import type { PdfTextRun } from "../extractor/pdf-source";

const SIZE = 10;
const run = (text: string, x: number, y: number): PdfTextRun => ({
  text,
  x,
  y,
  width: text.length * 5,
  height: SIZE,
  fontSize: SIZE,
  matrix: { a: SIZE, b: 0, c: 0, d: SIZE, e: x, f: y },
  fontId: undefined,
  weight: "normal",
  isRotated: false,
  hasEOL: false,
  markedContentId: undefined,
  isArtifact: false,
});
const line = (text: string, x: number, y: number): PdfTextRun[] => [run(text, x, y)];

/** Records each call, and answers one paragraph holding the lines' texts. */
const recorder = (): { calls: string[]; toBlocks: (segment: PdfTextRun[][]) => IRBlock[] } => {
  const calls: string[] = [];
  return {
    calls,
    toBlocks: (segment) => {
      const text = segment.map((l) => l.map((r) => r.text).join(" ")).join(" / ");
      calls.push(text);
      return [{ kind: "paragraph", inlines: [{ text }] }];
    },
  };
};

const titles = (header: boolean): PdfTextRun[][] => [
  ...(header ? [line("SOMMAIRE", 50, 700)] : []),
  line("Objet", 50, 600),
  line("Durée", 50, 580),
  line("Taux", 50, 560),
];

describe("buildContentsRows", () => {
  it("one row per entry, title | number, and what stands above is asked for FIRST", () => {
    const { calls, toBlocks } = recorder();
    const numbers = [line("4", 400, 600), line("4", 400, 580), line("5", 400, 560)];
    const blocks = buildContentsRows([titles(true), numbers], toBlocks)!;
    const table = blocks.find((b): b is IRTable => b.kind === "table")!;
    expect(
      table.rows.map((r) => r.cells.map((c) => (c.blocks[0] as { inlines: { text: string }[] }).inlines[0]!.text)),
    ).toEqual([
      ["Objet", "4"],
      ["Durée", "4"],
      ["Taux", "5"],
    ]);
    expect(blocks.indexOf(table)).toBe(1);
    // A picture of the cell goes with the first call (`pdf-image-anchors.ts#toBlocksWithImages`). Failure value: « Objet »
    // first, the logo in the cell of the first entry (`47` p3 before the line joints).
    expect(calls[0]).toBe("SOMMAIRE");
  });

  it("abstains when the numbers go down", () => {
    const numbers = [line("12", 400, 600), line("4", 400, 580), line("5", 400, 560)];
    expect(buildContentsRows([titles(false), numbers], recorder().toBlocks)).toBeUndefined();
  });

  it("abstains when the right column holds text between two entries", () => {
    const numbers = [line("4", 400, 600), line("total", 400, 590), line("4", 400, 580), line("5", 400, 560)];
    expect(buildContentsRows([titles(false), numbers], recorder().toBlocks)).toBeUndefined();
  });

  it("abstains under three entries", () => {
    const numbers = [line("4", 400, 600), line("4", 400, 580)];
    expect(buildContentsRows([titles(false), numbers], recorder().toBlocks)).toBeUndefined();
  });
});

describe("a hostile page is bounded (code review, 06/12/2026)", () => {
  it("a « contents list » of more than 200 entries is not one: the rule abstains", () => {
    // Failure value: a table of 201 rows, after scanning every title line for each number (lines of « 1 » on a crafted
    // page: equal numbers pass the « never down » reading).
    const count = 201;
    const left = Array.from({ length: count }, (_, i) => line("Titre", 50, 4000 - i * 15));
    const right = Array.from({ length: count }, (_, i) => line("1", 400, 4000 - i * 15));
    expect(buildContentsRows([left, right], recorder().toBlocks)).toBeUndefined();
  });

  it("200 entries are still a contents list, each title facing its number", () => {
    const count = 200;
    const left = Array.from({ length: count }, (_, i) => line(`Titre ${i}`, 50, 4000 - i * 15));
    const right = Array.from({ length: count }, (_, i) => line(String(i + 1), 400, 4000 - i * 15));
    const table = buildContentsRows([left, right], recorder().toBlocks)!.find((b): b is IRTable => b.kind === "table")!;
    expect(table.rows).toHaveLength(200);
    const cellText = (r: number, c: number): string =>
      (table.rows[r]!.cells[c]!.blocks[0] as { inlines: { text: string }[] }).inlines[0]!.text;
    expect([cellText(0, 0), cellText(0, 1), cellText(199, 0), cellText(199, 1)]).toEqual([
      "Titre 0",
      "1",
      "Titre 199",
      "200",
    ]);
  });
});
