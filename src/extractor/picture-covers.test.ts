/** `coveredPictures`: a picture painted, then wholly hidden by a solid opaque rectangle filled after it, is not published
 *  (decision of Mikolaj, 18/12/2026). Specimen: 06-homes-england p1, the skyline strip under the cover's teal. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "./pdf";
import type { PdfOperator } from "./pdf-ops";
import { coveredPictures } from "./picture-covers";

const save: PdfOperator = { operator: "save", operands: null };
const restore: PdfOperator = { operator: "restore", operands: null };
const colour: PdfOperator = { operator: "setFillRGBColor", operands: ["#58c5c7"] };
const picture = (x = 10, y = 10, width = 100, height = 50): PdfOperator[] => [
  save,
  { operator: "transform", operands: { a: width, b: 0, c: 0, d: height, e: x, f: y } },
  { operator: "paintImageXObject", operands: ["Im1", undefined] },
  restore,
];
const rectangle = (x = 0, y = 0, width = 600, height = 800, paint = "fill"): PdfOperator => ({
  operator: "constructPath",
  operands: {
    paint,
    subpaths: [
      [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
        { x, y },
      ],
    ],
  },
});
/** How many of the pictures of `ops` are covered. */
const countOf = (ops: PdfOperator[], isLayerVisible?: (group: unknown) => boolean): number =>
  coveredPictures(ops, isLayerVisible).size;

describe("coveredPictures (ISO 32000-2 §8.2, the painters model)", () => {
  it("names the operator of a picture wholly under a solid rectangle filled after it", () => {
    expect([...coveredPictures([...picture(), colour, rectangle()])]).toEqual([2]);
  });

  it("the same picture painted again over the rectangle is kept: each painting is judged", () => {
    expect([...coveredPictures([...picture(), colour, rectangle(), ...picture()])]).toEqual([2]);
  });

  it("keeps a picture painted after the fill, or that sticks out of it", () => {
    expect(countOf([colour, rectangle(), ...picture()])).toBe(0);
    expect(countOf([...picture(), colour, rectangle(0, 0, 100, 800)])).toBe(0);
  });

  it("a sliver past the fill is no reason to publish it (06-homes p1, 1.5 pt of 595), a twentieth is", () => {
    // FAILS WITH (18/12/2026): expected +0 to be 1 (a picture wholly inside the fill only).
    expect(countOf([...picture(0, 26, 595, 92), colour, rectangle(1.5, 0, 600, 800)])).toBe(1);
    expect(countOf([...picture(0, 26, 595, 92), colour, rectangle(30, 0, 600, 800)])).toBe(0);
  });

  it("keeps it at every doubt: a stroke, an opacity, a graphics state dictionary, an unread colour, a hidden layer", () => {
    expect(countOf([...picture(), colour, rectangle(0, 0, 600, 800, "stroke")])).toBe(0);
    const gs: PdfOperator = { operator: "setGState", operands: [[["ca", 0.5]]] };
    expect(countOf([...picture(), colour, gs, rectangle()])).toBe(0);
    expect(countOf([...picture(), { operator: "setFillColourUnknown", operands: null }, rectangle()])).toBe(0);
    const layer: PdfOperator = { operator: "beginMarkedContentProps", operands: ["OC", { id: 1 }] };
    const end: PdfOperator = { operator: "endMarkedContent", operands: null };
    expect(countOf([...picture(), colour, layer, rectangle(), end], () => false)).toBe(0);
  });

  it("keeps it when the fill is cut by a clip, or runs through letters used as a clip", () => {
    const window = rectangle(0, 0, 50, 50);
    const clip: PdfOperator = {
      operator: "constructPath",
      operands: { ...(window.operands as object), paint: undefined, clip: true },
    };
    expect(countOf([...picture(), colour, clip, rectangle()])).toBe(0);
    const letters: PdfOperator[] = [
      { operator: "setTextRenderingMode", operands: [7] },
      { operator: "showText", operands: [[]] },
    ];
    expect(countOf([...picture(), colour, ...letters, rectangle()])).toBe(0);
  });

  it("20 000 pictures under 5 000 small fills stay fast, and past the cap nothing is covered", () => {
    const many = Array.from({ length: 20_000 }, () => picture()).flat();
    const fills = Array.from({ length: 5_000 }, () => rectangle(0, 0, 1, 1));
    const start = performance.now();
    expect(countOf([...many, colour, ...fills])).toBe(0);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

describe("06-homes-england: the skyline strip under the cover", () => {
  it("p1 publishes the emblem and ONE skyline; the strip of the following pages stays", async () => {
    const file = join(
      dirname(fileURLToPath(import.meta.url)),
      "../../fixtures/docx-reel/06-homes-england-ims-registration-Word.pdf",
    );
    const { pages } = await extractPdf(new Uint8Array(readFileSync(file)));
    const count = (page: number): number => {
      let images = 0;
      walkBlocks(pages[page - 1] ?? [], (block) => {
        if (block.kind === "image") images += 1;
      });
      return images;
    };
    expect([count(1), count(2), count(3), count(4)]).toEqual([2, 1, 1, 1]);
  }, 60_000);
});
