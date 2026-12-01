/** The colour conversions of a JPEG's components: YCbCr to RGB and YCCK to CMY, either the reader's reference (the
 *  constants of the decoder this reader was first measured against) or libjpeg's (jdcolor.c: 16-bit fixed-point
 *  tables, `FIX(x) = (int)(x * 65536 + 0.5)`, rounding by an added half then an arithmetic shift). The libjpeg values
 *  are worked by hand from those tables. */
import { describe, expect, it } from "vitest";

import { writeYCbCrAsRgb, ycckToCmy } from "./jpeg-colour";

const rgbOf = (y: number, cb: number, cr: number, conversion: "reference" | "libjpeg"): number[] => {
  const out = new Uint8Array(3);
  writeYCbCrAsRgb(Uint8Array.from([y, cb, cr]), out, 1, conversion);
  return [...out];
};

describe("the colour conversions of a JPEG", () => {
  it("YCbCr to RGB: the reference and libjpeg agree on most pixels", () => {
    expect(rgbOf(100, 60, 200, "reference")).toEqual([201, 72, 0]);
    expect(rgbOf(100, 60, 200, "libjpeg")).toEqual([201, 72, 0]);
  });

  it("YCbCr to RGB: libjpeg's fixed point where the reference rounds otherwise", () => {
    // Green, libjpeg: (-22554 x 82 + 32768 + -46802 x -113) >> 16 = 3471966 >> 16 = 52. Reference: 52.509 -> 53.
    expect(rgbOf(0, 210, 15, "reference")).toEqual([0, 53, 145]);
    expect(rgbOf(0, 210, 15, "libjpeg")).toEqual([0, 52, 145]);
  });

  it("YCCK to CMY: 255 less the RGB, libjpeg's way and the reference's", () => {
    // libjpeg: C = 255 - (0 - 158) clamped to 255, M = 255 - 52 = 203, Y = 255 - 145 = 110.
    expect(ycckToCmy(0, 210, 15, "libjpeg")).toEqual([255, 203, 110]);
    expect(ycckToCmy(0, 210, 15, "reference")).toEqual([255, 202, 110]);
  });
});
