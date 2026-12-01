/** Dequantization, inverse DCT and clamping of one 8 x 8 block, with the integer arithmetic of the vendored decoder's
 *  `quantizeAndInverse` (a port of poppler's Loeffler-Ligtenberg-Moschytz IDCT). The values below are worked by hand
 *  from that arithmetic. */
import { describe, expect, it } from "vitest";

import { createInverseDct } from "./inverse-dct";

function blockOf(entries: Record<number, number>): Int16Array {
  const block = new Int16Array(64);
  for (const [index, value] of Object.entries(entries)) block[Number(index)] = value;
  return block;
}

const FLAT_ONE = new Int32Array(64).fill(1);

describe("the inverse DCT of one block", () => {
  const inverse = createInverseDct();

  it("gives mid-grey (128) for a block of zero coefficients", () => {
    const out = new Uint8Array(64);
    inverse(blockOf({}), 0, FLAT_ONE, out);
    expect([...out]).toEqual(Array.from({ length: 64 }, () => 128));
  });

  it("gives a flat block for a DC-only block: DC 8 at step 1 is 129", () => {
    // Rows: (5793 x 8 + 512) >> 10 = 45 on row 0. Columns: (5793 x 45 + 8192) >> 14 = 16; 128 + ((16 + 8) >> 4) = 129.
    const out = new Uint8Array(64);
    inverse(blockOf({ 0: 8 }), 0, FLAT_ONE, out);
    expect([...out]).toEqual(Array.from({ length: 64 }, () => 129));
  });

  it("multiplies by the quantization step before the transform", () => {
    const out = new Uint8Array(64);
    inverse(blockOf({ 0: 1 }), 0, new Int32Array(64).fill(8), out);
    expect(out[0]).toBe(129);
  });

  it("clamps to [0, 255]", () => {
    const out = new Uint8Array(64);
    inverse(blockOf({ 0: 2000 }), 0, FLAT_ONE, out);
    expect(out[63]).toBe(255);
    inverse(blockOf({ 0: -2000 }), 0, FLAT_ONE, out);
    expect(out[63]).toBe(0);
  });

  it("reads the block at the given offset of a larger coefficient array", () => {
    const coefficients = new Int16Array(128);
    coefficients[64] = 8;
    const out = new Uint8Array(64);
    inverse(coefficients, 64, FLAT_ONE, out);
    expect(out[0]).toBe(129);
  });

  it("turns one horizontal AC coefficient into a left-right ramp", () => {
    // Coefficient (0, 1) positive: the left of each row is brighter than the right.
    const out = new Uint8Array(64);
    inverse(blockOf({ 1: 40 }), 0, FLAT_ONE, out);
    expect(out[0]).toBeGreaterThan(out[7]!);
    expect(out[0]).toBe(out[56]);
  });
});
