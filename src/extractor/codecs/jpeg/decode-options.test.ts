/** The rendering options of our decoder, each OFF by default: `idct: "islow"` (libjpeg's accurate integer IDCT) and
 *  `upsampling: "fancy"` (libjpeg-turbo's triangle-filter chroma upsampling). Together they give libjpeg-turbo's own
 *  components: on `fixtures/jpeg/ours-420-64x48.jpg` (YCbCr 4:2:0) the hash below is that of libjpeg-turbo's YCbCr
 *  output, read through Pillow 12.3 (`Image.draft("YCbCr", size)`, libjpeg-turbo with the jpeg 8 API), 01/12/2026.
 *  Measured on the 259 decodable files of the corpus (245 baseline, 14 progressive) the same day: both options together
 *  give libjpeg-turbo's components on every file; each option alone is closer to it on every file it changes and
 *  farther on none. With the reader's `colour: "libjpeg"` too, the RGB and the YCCK are libjpeg-turbo's on every file
 *  (`pdf-image-pixels.jpeg-choice.test.ts`). */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { decodeRaw } from "../vendor/jpeg-js-decoder.cjs";
import { decodeBaselineJpeg } from "./decode-baseline";

const JPEG = new Uint8Array(readFileSync(join(__dirname, "../../../../fixtures/jpeg/ours-420-64x48.jpg")));
const LIBJPEG_TURBO_YCBCR_SHA256 = "04b62dd67906c4d0bc60bb8767938931c6fe8f1f2d25957f107c4a68095b91b9";
const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

describe("the rendering options of our decoder", () => {
  it("are off by default: the vendored decoder's bytes", () => {
    expect(sha256(decodeBaselineJpeg(JPEG).data)).toBe(sha256(decodeRaw(JPEG, {}).data));
  });

  it("give libjpeg-turbo's components when both are on", () => {
    expect(sha256(decodeBaselineJpeg(JPEG, { idct: "islow", upsampling: "fancy" }).data)).toBe(
      LIBJPEG_TURBO_YCBCR_SHA256,
    );
  });

  it("each change the output alone (neither is a no-op on a 4:2:0 picture)", () => {
    const vendored = sha256(decodeRaw(JPEG, {}).data);
    expect(sha256(decodeBaselineJpeg(JPEG, { idct: "islow" }).data)).not.toBe(vendored);
    expect(sha256(decodeBaselineJpeg(JPEG, { upsampling: "fancy" }).data)).not.toBe(vendored);
  });
});
