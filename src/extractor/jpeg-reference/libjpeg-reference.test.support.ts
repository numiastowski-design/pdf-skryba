/** The libjpeg-turbo references of the JPEG tests (`libjpeg-turbo.fixture.json`), and the reading of our output they
 *  are compared with.
 *  HOW THE REFERENCE WAS MADE (01/12/2026, sizes below the native one remade 02/12/2026 for `jpeg-skryba` 0.5.0;
 *  Pillow 12.3.0 over libjpeg-turbo 3.1.4.1, a scratch script, not kept): each JPEG the tests read
 *  (`repo-jpegs.test.support.ts`, `layouts.test.support.ts`) was written to a file and opened by Pillow. Components:
 *  Pillow's `YCbCr` mode for a YCbCr picture, the decoded samples for grey or untransformed RGB, and for four
 *  components 255 − Pillow's inverted CMYK (for YCCK that is libjpeg's YCCK → CMYK conversion, so a YCCK picture is
 *  compared once converted, `convertJpegToCmyk`). RGB: Pillow's `RGB` for one or three components; for four, our
 *  DeviceCMYK polynomial (`pdf-colour-ours.ts`) on libjpeg-turbo's CMYK — the polynomial is ours, not libjpeg's.
 *  WHAT EACH SIZE IS:
 *  - "native": libjpeg-turbo's full-size decode.
 *  - smaller than the native size (the half size, rounded down, of every picture): libjpeg-turbo's SCALED decode
 *    (`scale_num/scale_denom`, what Pillow's `draft()` asks for) at the smallest of 1/2, 1/4, 1/8 of the picture,
 *    rounded up, that covers the size asked for — the scale `jpeg-skryba` starts from. Where that is the size asked for
 *    (both sides even: 69 of the 114 pictures), the reference is libjpeg-turbo's bytes alone. Elsewhere (a side odd: 45
 *    of 114, all at 1/2), the decoder's nearest-sample rule (`jpeg-skryba`: output row y takes source row
 *    ⌊y · source height / height⌋, the same for columns) is applied to libjpeg-turbo's scaled planes: the resampling is
 *    ours, not libjpeg's. `draft()` cannot ask 1/2 of an odd side (it rounds down), so the scale was set on the opened
 *    file as `draft()` sets it; on the 69 `draft()` can ask for, both gave the same bytes.
 *  - larger than the native size (the layouts, enlarged by half): the same nearest-sample rule on libjpeg-turbo's
 *    full-size planes.
 *  Before 0.5.0 a smaller size was that rule on the full-size planes: the 114 smaller-size entries moved on
 *  02/12/2026, the 114 native and the 19 larger ones came out of the remake unchanged.
 *  Hashes: sha256 of the bytes, interleaved, row by row.
 *  With `JSIMD_FORCENONE=1`, libjpeg-turbo's C code: its x86 SIMD path differs from its C code (`jidctint.c`,
 *  `jidctred.c`, which ours follows) on the extreme coefficients of 8 of the 19 built layouts; on the 95 pictures of the
 *  repository both give the same bytes, at both sizes (measured 02/12/2026). */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { convertJpegToCmyk, type RawComponents } from "jpeg-skryba";

export interface ReferenceHashes {
  readonly components: string;
  readonly rgb: string;
}

type Group = Readonly<Record<string, Readonly<Record<string, ReferenceHashes>>>>;

const reference = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "libjpeg-turbo.fixture.json"), "utf8"),
) as {
  readonly repository: Group;
  readonly layouts: Group;
};

export const REPOSITORY_REFERENCE = reference.repository;
export const LAYOUT_REFERENCE = reference.layouts;

export const sha256 = (data: Uint8Array): string => createHash("sha256").update(data).digest("hex");

/** The key of a size in the reference: "native", or "WxH". */
export const sizeKey = (size: { width: number; height: number } | undefined): string =>
  size === undefined ? "native" : `${size.width}x${size.height}`;

/** The components as the reference holds them: as decoded, a YCCK picture converted to CMYK first. */
export function comparableComponents(raw: RawComponents): Uint8Array {
  return raw.ycck ? convertJpegToCmyk(raw) : raw.data;
}
