/** The memory shape of our baseline decoder: when the first scan holds every component, the typed arrays it allocates
 *  are the output plus a band of one MCU row and a ring of two units of lines, not the coefficients nor the lines of
 *  the whole picture. Measured by counting the bytes of every typed array constructed during a decode of a built
 *  512 x 256 YCbCr 4:4:4 picture: output 384 KB; the vendored layout would add 768 KB of coefficients and 384 KB of
 *  lines. On the 8-megapixel CMYK picture of the corpus, peak resident memory went from 166-186 MB (vendored) to
 *  92-93 MB (ours), measured 01/12/2026. */
import { afterEach, describe, expect, it } from "vitest";

import { decodeBaselineJpeg } from "./decode-baseline";
import { buildJpeg, rampQuantTable, seededCoefficients } from "./jpeg-builder.test.support";

const ORIGINALS = { Uint8Array, Int16Array, Int32Array };

afterEach(() => Object.assign(globalThis, ORIGINALS));

/** Replaces the typed-array constructors by counting ones; returns the running byte count. */
function countTypedArrayBytes(): { bytes: number } {
  const counter = { bytes: 0 };
  for (const [name, original] of Object.entries(ORIGINALS)) {
    const counting = new Proxy(original, {
      construct(target, args: unknown[]) {
        const made = Reflect.construct(target, args) as { byteLength: number };
        if (typeof args[0] === "number") counter.bytes += made.byteLength;
        return made;
      },
    });
    Object.assign(globalThis, { [name]: counting });
  }
  return counter;
}

describe("the memory of a baseline decode", () => {
  it("allocates the output and a few block rows, not the whole picture's coefficients or lines", () => {
    const jpeg = buildJpeg({
      width: 512,
      height: 256,
      components: [1, 2, 3].map((id) => ({ id, h: 1, v: 1, tq: 0 })),
      quantTables: new Map([[0, rampQuantTable()]]),
      coefficient: seededCoefficients(7),
    });
    const counter = countTypedArrayBytes();
    const raw = decodeBaselineJpeg(jpeg);
    Object.assign(globalThis, ORIGINALS);
    const output = raw.data.byteLength;
    expect(output).toBe(512 * 256 * 3);
    // Band: 3 x 64 blocks x 128 B = 24 KB; ring: 3 x 16 lines x 512 B = 24 KB; tables and scratch: a few KB.
    expect(counter.bytes - output).toBeLessThanOrEqual(64 * 1024);
  });
});
