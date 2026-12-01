/** The vendored JPEG decoder's memory shape: the DCT coefficients of a component live in ONE typed array, not in one
 *  small typed array per 8 x 8 block. Per-block arrays cost an object header each: on an 8-megapixel CMYK picture
 *  (about 500 000 blocks) the decoder peaked near 490 MB for a 31 MB output, measured 01/12/2026, and a 512 MB worker
 *  was killed. The fixture `fixtures/jpeg/ours-420-64x48.jpg` is a 64 x 48 YCbCr 4:2:0 picture: 72 blocks once the
 *  MCUs are padded (48 luma, 12 per chroma component). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { decodeRaw } from "./vendor/jpeg-js-decoder.cjs";

const JPEG = new Uint8Array(readFileSync(join(__dirname, "../../../fixtures/jpeg/ours-420-64x48.jpg")));
const BLOCKS_IN_FIXTURE = 72;
/** At most 4 quantization tables (T.81 B.2.4.1), plus, for each of the 3 components, one IDCT scratch array and one
 *  coefficient array. Whatever the picture's size, this is the ceiling. */
const FIXED_ALLOCATIONS_CEILING = 4 + 3 * 2;

const OriginalInt16Array = globalThis.Int16Array;
const OriginalInt32Array = globalThis.Int32Array;

/** A typed-array constructor that counts its constructions, otherwise the original. */
function counting<T extends Int16ArrayConstructor | Int32ArrayConstructor>(original: T, onConstruct: () => void): T {
  return new Proxy(original, {
    construct(target, args: unknown[]) {
      onConstruct();
      return Reflect.construct(target, args) as object;
    },
  });
}

afterEach(() => {
  globalThis.Int16Array = OriginalInt16Array;
  globalThis.Int32Array = OriginalInt32Array;
});

describe("the vendored JPEG decoder's coefficient storage", () => {
  it("allocates a fixed handful of typed arrays, not one per 8 x 8 block", () => {
    let constructed = 0;
    globalThis.Int16Array = counting(OriginalInt16Array, () => (constructed += 1));
    globalThis.Int32Array = counting(OriginalInt32Array, () => (constructed += 1));
    const raw = decodeRaw(JPEG, {});
    globalThis.Int16Array = OriginalInt16Array;
    globalThis.Int32Array = OriginalInt32Array;

    expect([raw.width, raw.height, raw.numComponents]).toEqual([64, 48, 3]);
    expect(constructed, `typed arrays constructed while decoding ${BLOCKS_IN_FIXTURE} blocks`).toBeLessThanOrEqual(
      FIXED_ALLOCATIONS_CEILING,
    );
  });
});
