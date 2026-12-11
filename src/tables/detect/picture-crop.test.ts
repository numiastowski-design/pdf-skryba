/** The share of a picture its clip lets through (`./picture-crop.ts`), on matrices built in memory. Moved from
 *  `extractor/pdf-image-window.test.ts` on 11/12/2026 with the rule. */
import { describe, expect, it } from "vitest";

import { pictureCrop } from "./picture-crop";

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
