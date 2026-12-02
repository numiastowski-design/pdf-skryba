/** The colour conversions of a JPEG's components (JFIF / T.871 YCbCr, Adobe Technical Note #5116 YCCK), libjpeg's own
 *  (jdcolor.c `build_ycc_rgb_table`, `ycc_rgb_convert`, `ycck_cmyk_convert`, unchanged in libjpeg-turbo): 16-bit
 *  fixed-point tables, `FIX(x) = (int)(x * 65536 + 0.5)`, Cr->R and Cb->B rounded by an added half, the green terms
 *  summed with one half then shifted, every result clamped to [0, 255].
 *  NOT here: the decoding of the components (the `jpeg-skryba` dependency), the CMYK -> RGB conversion
 *  (`pdf-colour-ours.ts`). */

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
export function writeYCbCrAsRgb(yCbCr: Uint8Array, data: Uint8Array, pixelCount: number): void {
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    const [red, green, blue] = libjpegRgb(yCbCr[pixel * 3]!, yCbCr[pixel * 3 + 1]!, yCbCr[pixel * 3 + 2]!);
    data[pixel * 3] = clamp(red);
    data[pixel * 3 + 1] = clamp(green);
    data[pixel * 3 + 2] = clamp(blue);
  }
}

/** The C, M, Y of a YCCK pixel's Y, Cb, Cr (K is unchanged): 255 less the RGB of the YCbCr. */
export function ycckToCmy(luma: number, cb: number, cr: number): [number, number, number] {
  const [red, green, blue] = libjpegRgb(luma, cb, cr);
  return [clamp(255 - red), clamp(255 - green), clamp(255 - blue)];
}
