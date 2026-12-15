/** A line beside a picture, within its height (`./pdf-region-order.ts#imageFrontier`): read left to right. Welcome
 *  booklet p8 (14/12/2026): a logo, an arrow, then the web address, one row; the address's middle 1 pt above the logo's
 *  median sent it before the logo. */
import { describe, expect, it } from "vitest";
import type { IRBlock } from "doc-ir";
import type { PageRegion } from "../model";
import type { PdfTextRun } from "../extractor/pdf-source";
import { interleaveRegions } from "./pdf-region-order";

const image = (id: string): IRBlock => ({ kind: "image", ref: { sha256: id, mimeType: "image/png" } });
const frag = (text: string, x: number, width: number, y: number, height = 12) =>
  ({ text, x, y, width, height }) as never;
const para = (items: { text: string }[]): IRBlock[] =>
  items.map((i) => ({ kind: "paragraph", inlines: [{ text: i.text }] }));
const labels = (blocks: IRBlock[]): string[] =>
  blocks.map((b) =>
    b.kind === "paragraph" ? b.inlines[0]!.text : b.kind === "image" ? `image:${b.ref.sha256}` : b.kind,
  );
const picture = (xMin: number, xMax: number): PageRegion => ({
  top: 470,
  bottom: 470,
  xMin,
  blocks: [image("logo")],
  consumesBand: false,
  orderAt: 435,
  box: { top: 470, bottom: 400, xMin, xMax },
});

describe("a line beside a picture, across its median, reads left to right", () => {
  it("🔴 a line right of the picture comes after it, its middle above the median or not (booklet p8)", () => {
    // FAILS WITH: expected [ 'https://example.com', 'image:logo' ] to deeply equal [ 'image:logo', 'https://example.com' ]
    const items = [frag("https://example.com", 370, 160, 432)];
    expect(labels(interleaveRegions(items, [picture(60, 130)], para))).toEqual(["image:logo", "https://example.com"]);
  });

  it("a line right of the picture within one half keeps the median: labels beside a screenshot (MFA guide)", () => {
    // Failure value: the picture before a label lying wholly in its upper half.
    const items = [frag("Label", 370, 60, 450)];
    expect(labels(interleaveRegions(items, [picture(60, 130)], para))).toEqual(["Label", "image:logo"]);
  });

  it("a line left of the picture still goes by its half: above the median, before it", () => {
    // Failure value: the picture first, the text on its left read after it.
    const items = [frag("Caption on the left", 60, 160, 432)];
    expect(labels(interleaveRegions(items, [picture(370, 530)], para))).toEqual(["Caption on the left", "image:logo"]);
  });
});

/** The column beside a raised picture (`./pdf-region-order.ts#besideRun`) ends where the next region in reading order
 *  begins: counter-review of 15/12/2026, two synthetic pages. */
describe("the column beside a raised picture stops at the next region", () => {
  const column = (from: number, to: number): PdfTextRun[] => {
    const lines: PdfTextRun[] = [];
    for (let y = from; y >= to; y -= 14) lines.push(frag(`L${y}`, 220, 300, y, 10));
    return lines;
  };
  const icon = (id: string, top: number, bottom: number): PageRegion => ({
    top,
    bottom: top,
    xMin: 60,
    blocks: [image(id)],
    consumesBand: false,
    orderAt: (top + bottom) / 2,
    box: { top, bottom, xMin: 60, xMax: 200 },
  });

  it("🔴 a table lower in the column: the lines below the table stay after it", () => {
    // FAILED WITH (before the fix): […, 'L578', 'AFTER460', 'AFTER446', 'table'] — the text below the table read first.
    const table: PageRegion = {
      top: 550,
      bottom: 480,
      xMin: 220,
      blocks: [{ kind: "table", rows: [] } as never],
      consumesBand: true,
      orderAt: 550,
      box: { top: 550, bottom: 480, xMin: 220, xMax: 520 },
    };
    const items = [...column(690, 578), frag("AFTER460", 220, 300, 460, 10), frag("AFTER446", 220, 300, 446, 10)];
    expect(labels(interleaveRegions(items, [icon("A", 700, 580), table], para))).toEqual([
      "image:A",
      ...column(690, 578).map((run) => run.text),
      "table",
      "AFTER460",
      "AFTER446",
    ]);
  });

  it("🔴 two stacked pictures beside one column: the second comes before the lines beside it", () => {
    // FAILED WITH (before the fix): expected 18 to be less than 11 — picture B last, after all the text beside it.
    const items = column(690, 466);
    const out = labels(interleaveRegions(items, [icon("A", 700, 600), icon("B", 560, 460)], para));
    expect(out.indexOf("image:B")).toBeLessThan(out.indexOf("L550"));
    expect(out.indexOf("image:B")).toBeGreaterThan(out.indexOf("L564"));
    expect(out.filter((label) => label.startsWith("L"))).toEqual(items.map((run) => run.text));
  });
});
