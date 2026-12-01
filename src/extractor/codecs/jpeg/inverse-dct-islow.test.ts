/** The inverse DCT with libjpeg's "accurate integer" arithmetic (`jpeg_idct_islow`, jidctint.c). Checked here: a flat
 *  block, the range limit, and closeness to the exact transform (T.81 A.3.3) within one level on seeded blocks. Its
 *  agreement with libjpeg-turbo itself is held on every JPEG of the repository (`decode-baseline.fixtures.test.ts`). */
import { describe, expect, it } from "vitest";

import { createIslowInverseDct } from "./inverse-dct-islow";

const FLAT_ONE = new Int32Array(64).fill(1);

/** The exact inverse DCT of T.81 A.3.3, level-shifted, rounded and clamped. */
function exactInverse(coefficients: Int16Array, quantization: Int32Array): number[] {
  const out: number[] = [];
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      let sum = 0;
      for (let v = 0; v < 8; v += 1) {
        for (let u = 0; u < 8; u += 1) {
          const cu = u === 0 ? Math.SQRT1_2 : 1;
          const cv = v === 0 ? Math.SQRT1_2 : 1;
          const value = coefficients[v * 8 + u]! * quantization[v * 8 + u]!;
          sum +=
            cu * cv * value * Math.cos(((2 * x + 1) * u * Math.PI) / 16) * Math.cos(((2 * y + 1) * v * Math.PI) / 16);
        }
      }
      out.push(Math.min(255, Math.max(0, Math.round(sum / 4 + 128))));
    }
  }
  return out;
}

describe("libjpeg's accurate integer inverse DCT", () => {
  const inverse = createIslowInverseDct();

  it("gives a flat block for a DC-only block: DC 8 at step 1 is 129", () => {
    const block = new Int16Array(64);
    block[0] = 8;
    const out = new Uint8Array(64);
    inverse(block, 0, FLAT_ONE, out);
    expect([...out]).toEqual(Array.from({ length: 64 }, () => 129));
  });

  it("clamps to [0, 255] through libjpeg's range-limit table", () => {
    const block = new Int16Array(64);
    const out = new Uint8Array(64);
    block[0] = 1500;
    inverse(block, 0, FLAT_ONE, out);
    expect(out[0]).toBe(255);
    block[0] = -1500;
    inverse(block, 0, FLAT_ONE, out);
    expect(out[0]).toBe(0);
  });

  it("stays within one level of the exact transform on seeded blocks", () => {
    let state = 12345;
    const next = () => (state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0);
    let worst = 0;
    for (let trial = 0; trial < 200; trial += 1) {
      const block = new Int16Array(64);
      for (let k = 0; k < 64; k += 1)
        block[k] = k === 0 ? (next() % 300) - 150 : next() % 4 === 0 ? (next() % 41) - 20 : 0;
      const out = new Uint8Array(64);
      inverse(block, 0, FLAT_ONE, out);
      const exact = exactInverse(block, FLAT_ONE);
      for (let i = 0; i < 64; i += 1) worst = Math.max(worst, Math.abs(out[i]! - exact[i]!));
    }
    expect(worst).toBeLessThanOrEqual(1);
  });
});
