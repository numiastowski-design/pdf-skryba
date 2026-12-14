/** A line beside a picture, within its height (`./pdf-region-order.ts#imageFrontier`): read left to right. Welcome
 *  booklet p8 (14/12/2026): a logo, an arrow, then the web address, one row; the address's middle 1 pt above the logo's
 *  median sent it before the logo. */
import { describe, expect, it } from "vitest";
import type { IRBlock } from "doc-ir";
import type { PageRegion } from "../model";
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
