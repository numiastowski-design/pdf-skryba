/** The colour conversions of a JPEG's components, libjpeg's (jdcolor.c: 16-bit fixed-point tables,
 *  `FIX(x) = (int)(x * 65536 + 0.5)`, rounding by an added half then an arithmetic shift): YCbCr to RGB and YCCK to
 *  CMY. The values are worked by hand from those tables; the pixel chosen is one where a floating-point conversion
 *  rounds otherwise (green 52.509, which libjpeg gives as 52). */
import { describe, expect, it } from "vitest";

import { writeYCbCrAsRgb, ycckToCmy } from "./jpeg-colour";

const rgbOf = (y: number, cb: number, cr: number): number[] => {
  const out = new Uint8Array(3);
  writeYCbCrAsRgb(Uint8Array.from([y, cb, cr]), out, 1);
  return [...out];
};

describe("the colour conversions of a JPEG", () => {
  it("YCbCr to RGB, clamped", () => {
    expect(rgbOf(100, 60, 200)).toEqual([201, 72, 0]);
  });

  it("YCbCr to RGB: libjpeg's fixed point, not a floating-point rounding", () => {
    // Green: (-22554 x 82 + 32768 + -46802 x -113) >> 16 = 3471966 >> 16 = 52.
    expect(rgbOf(0, 210, 15)).toEqual([0, 52, 145]);
  });

  it("YCCK to CMY: 255 less the RGB", () => {
    // C = 255 - (0 - 158) clamped to 255, M = 255 - 52 = 203, Y = 255 - 145 = 110.
    expect(ycckToCmy(0, 210, 15)).toEqual([255, 203, 110]);
  });
});
