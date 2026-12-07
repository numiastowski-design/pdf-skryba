/** The window a page's clip cuts in a picture (`./pdf-image-window.ts`), on matrices and pixels built in memory. */
import { describe, expect, it } from "vitest";

import { cropPixels, pictureCrop } from "./pdf-image-window";
import type { PdfImageData } from "./pdf-images";

/** A picture painted upright over x 50 to 150, y 100 to 300 (ISO 32000-1 §8.9.4: the unit square through the CTM). */
const UPRIGHT = { a: 100, b: 0, c: 0, d: 200, e: 50, f: 100 };

describe("pictureCrop", () => {
  it("gives the shares of the picture a clip lets through, row 0 at the top (`31-Guide` p1, the GIEE logo)", () => {
    // Failure value: undefined (the whole sheet published and placed, its foot in the title).
    expect(pictureCrop(UPRIGHT, { xMin: 60, xMax: 150, yMin: 100, yMax: 250 })).toEqual({
      left: 0.1,
      right: 1,
      top: 0.25,
      bottom: 1,
    });
  });

  it("follows a picture drawn upside down: its row 0 at the bottom", () => {
    const flipped = { a: 100, b: 0, c: 0, d: -200, e: 50, f: 300 };
    expect(pictureCrop(flipped, { xMin: 50, xMax: 150, yMin: 100, yMax: 250 })).toEqual({
      left: 0,
      right: 1,
      top: 0,
      bottom: 0.75,
    });
  });

  it("cuts nothing when the clip takes 1 pt or less from every edge (rounding, not a crop)", () => {
    expect(pictureCrop(UPRIGHT, { xMin: 50.1, xMax: 149, yMin: 100, yMax: 300 })).toBeUndefined();
  });

  it("cuts nothing in a turned picture: its box and its pixels no longer share axes", () => {
    const turned = { a: 0, b: 100, c: -200, d: 0, e: 250, f: 100 };
    expect(pictureCrop(turned, { xMin: 60, xMax: 250, yMin: 100, yMax: 150 })).toBeUndefined();
  });
});

describe("cropPixels", () => {
  it("keeps the rows and columns of the window, whole pixels outward", () => {
    // 4 × 2, RGBA, each pixel's red = its index.
    const data = Array.from({ length: 8 }, (_, index) => [index, 0, 0, 255]).flat();
    const pixels: PdfImageData = { width: 4, height: 2, format: "rgba-32", data };
    const cropped = cropPixels(pixels, { left: 0.5, right: 1, top: 0.4, bottom: 1 });
    expect(cropped).toMatchObject({ width: 2, height: 2, format: "rgba-32" });
    expect(Array.from(cropped!.data).filter((_, index) => index % 4 === 0)).toEqual([2, 3, 6, 7]);
  });

  it("crops a JPEG's pixels too (3 bytes a pixel)", () => {
    const pixels: PdfImageData = { width: 2, height: 1, format: "rgb-24", data: [1, 2, 3, 4, 5, 6] };
    expect(cropPixels(pixels, { left: 0.5, right: 1, top: 0, bottom: 1 })).toEqual({
      width: 1,
      height: 1,
      format: "rgb-24",
      data: new Uint8Array([4, 5, 6]),
    });
  });

  it("leaves a 1-bit picture whole: its bits are packed by row", () => {
    const pixels: PdfImageData = { width: 8, height: 1, format: "gray-1", data: [0b10101010] };
    expect(cropPixels(pixels, { left: 0.5, right: 1, top: 0, bottom: 1 })).toBeUndefined();
  });
});
