/** The colour conversions of a JPEG's components (JFIF / T.871 YCbCr, Adobe Technical Note #5116 YCCK):
 *  - "reference" (the default): the constants and rounding of the decoder this reader was measured against (floating
 *    point, stored as in a clamped 8-bit array), byte-identical to what the reader always gave;
 *  - "libjpeg": libjpeg's own (jdcolor.c `build_ycc_rgb_table`, `ycc_rgb_convert`, `ycck_cmyk_convert`, unchanged in
 *    libjpeg-turbo): 16-bit fixed-point tables, `FIX(x) = (int)(x * 65536 + 0.5)`, Cr->R and Cb->B rounded by an added
 *    half, the green terms summed with one half then shifted, every result clamped to [0, 255]. OFF by default,
 *    chosen by the `colour: "libjpeg"` rendering option (`codecs/jpeg-decoder-choice.ts`).
 *  NOT here: the decoding of the components (`codecs/jpeg/`), the CMYK -> RGB conversion (`pdf-colour-ours.ts`). */

import { roundToByte } from "./clamped-byte";

export type JpegColourConversion = "reference" | "libjpeg";

const SCALEBITS = 16;
const ONE_HALF = 1 << (SCALEBITS - 1);
const fix = (x: number): number => Math.trunc(x * 2 ** SCALEBITS + 0.5);

/** jdcolor.c's four tables, indexed by the 8-bit Cb or Cr. */
const CR_R = new Int32Array(256);
const CB_B = new Int32Array(256);
const CR_G = new Int32Array(256);
const CB_G = new Int32Array(256);
for (let i = 0; i < 256; i += 1) {
  const x = i - 128;
  CR_R[i] = (fix(1.402) * x + ONE_HALF) >> SCALEBITS;
  CB_B[i] = (fix(1.772) * x + ONE_HALF) >> SCALEBITS;
  CR_G[i] = -fix(0.71414) * x;
  CB_G[i] = -fix(0.34414) * x + ONE_HALF;
}

const clamp = (value: number): number => (value < 0 ? 0 : Math.min(value, 255));

/** libjpeg's R, G, B of one pixel, unclamped. */
function libjpegRgb(y: number, cb: number, cr: number): [number, number, number] {
  return [y + CR_R[cr]!, y + ((CB_G[cb]! + CR_G[cr]!) >> SCALEBITS), y + CB_B[cb]!];
}

/** Y, Cb, Cr per pixel, converted into R, G, B in `data`. */
export function writeYCbCrAsRgb(
  yCbCr: Uint8Array,
  data: Uint8Array,
  pixelCount: number,
  conversion: JpegColourConversion,
): void {
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const y = yCbCr[pixel * 3]!;
    const cb = yCbCr[pixel * 3 + 1]!;
    const cr = yCbCr[pixel * 3 + 2]!;
    if (conversion === "libjpeg") {
      const [red, green, blue] = libjpegRgb(y, cb, cr);
      data[pixel * 3] = clamp(red);
      data[pixel * 3 + 1] = clamp(green);
      data[pixel * 3 + 2] = clamp(blue);
    } else {
      data[pixel * 3] = roundToByte(y - 179.456 + 1.402 * cr);
      data[pixel * 3 + 1] = roundToByte(y + 135.459 - 0.344 * cb - 0.714 * cr);
      data[pixel * 3 + 2] = roundToByte(y - 226.816 + 1.772 * cb);
    }
  }
}

/** The C, M, Y of a YCCK pixel's Y, Cb, Cr (K is unchanged): 255 less the RGB of the YCbCr. */
export function ycckToCmy(
  luma: number,
  cb: number,
  cr: number,
  conversion: JpegColourConversion,
): [number, number, number] {
  if (conversion === "libjpeg") {
    const [red, green, blue] = libjpegRgb(luma, cb, cr);
    return [clamp(255 - red), clamp(255 - green), clamp(255 - blue)];
  }
  return [
    roundToByte(434.456 - luma - 1.402 * cr),
    roundToByte(119.541 - luma + 0.344 * cb + 0.714 * cr),
    roundToByte(481.816 - luma - 1.772 * cb),
  ];
}
