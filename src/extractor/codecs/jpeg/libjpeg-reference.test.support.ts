/** The libjpeg-turbo references of the JPEG tests (`libjpeg-turbo.fixture.json`), and the reading of our output they
 *  are compared with.
 *  HOW THE REFERENCE WAS MADE (01/12/2026, Pillow 12.3.0 over libjpeg-turbo 3.1.4.1, a scratch script, not kept): each
 *  JPEG the tests read (`repo-jpegs.test.support.ts`, `layouts.test.support.ts`) was written to a file and opened by
 *  Pillow. Components: `Image.draft("YCbCr")` for a YCbCr picture, the decoded samples for grey or untransformed RGB,
 *  and for four components 255 − Pillow's inverted CMYK (for YCCK that is libjpeg's YCCK → CMYK conversion, so a YCCK
 *  picture is compared once converted, `ycckToCmy`). RGB: `convert("RGB")` for one or three components; for four, our
 *  DeviceCMYK polynomial (`pdf-colour-ours.ts`) on libjpeg-turbo's CMYK — the polynomial is ours, not libjpeg's. At a
 *  size other than the native one: the reader's nearest-sample rule (`resample.ts`) applied to libjpeg-turbo's
 *  full-size planes. Hashes: sha256 of the bytes, interleaved, row by row.
 *  With `JSIMD_FORCENONE=1`, libjpeg-turbo's C code: its x86 SIMD path differs from its C code (`jidctint.c`, which
 *  ours follows) on the extreme coefficients of 8 of the 18 built layouts; on the 95 pictures of the repository both
 *  give the same bytes (measured the same day). */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { ycckToCmy } from "../../jpeg-colour";
import type { RawComponents } from "./decode-baseline";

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
  if (!raw.ycck) return raw.data;
  const cmyk = new Uint8Array(raw.data);
  for (let i = 0; i < cmyk.length; i += 4) cmyk.set(ycckToCmy(cmyk[i]!, cmyk[i + 1]!, cmyk[i + 2]!), i);
  return cmyk;
}
