/** The inverse DCT of our decoder, with libjpeg's "accurate integer" arithmetic, `jpeg_idct_islow` of jidctint.c
 *  (IJG libjpeg 6b, kept unchanged in libjpeg-turbo, whose x86 SIMD version gives the same bytes on real pictures but
 *  not on the extreme coefficients of the tests' built layouts, measured 01/12/2026,
 *  `libjpeg-reference.test.support.ts`): the Loeffler-Ligtenberg-Moschytz
 *  algorithm with 13-bit constants, columns first with 2 extra bits, then rows, then libjpeg's range-limit table
 *  (`prepare_range_limit_table`, jdmaster.c).
 *  Our sums are exact (JavaScript numbers up to 2^53) where libjpeg's are `JLONG`; they differ only on overflow, which
 *  a conforming stream does not reach.
 *  NOT here: where the samples go (`component-lines.ts`). */

/** The transform of one block: `coefficients[offset .. offset + 63]` (natural order) times `quantization` (natural
 *  order), written as 64 samples into `out`. */
export type InverseDct = (coefficients: Int16Array, offset: number, quantization: Int32Array, out: Uint8Array) => void;

const CONST_BITS = 13;
const PASS1_BITS = 2;
const FIX_0_298631336 = 2446;
const FIX_0_390180644 = 3196;
const FIX_0_541196100 = 4433;
const FIX_0_765366865 = 6270;
const FIX_0_899976223 = 7373;
const FIX_1_175875602 = 9633;
const FIX_1_501321110 = 12299;
const FIX_1_847759065 = 15137;
const FIX_1_961570560 = 16069;
const FIX_2_053119869 = 16819;
const FIX_2_562915447 = 20995;
const FIX_3_072711026 = 25172;

/** `DESCALE(x, n)`: x / 2^n rounded, an arithmetic shift of the sum. */
const descale = (x: number, n: number): number => Math.floor((x + 2 ** (n - 1)) / 2 ** n);

/** libjpeg's post-IDCT range limit, indexed by `value & 1023` where `value` is the sample less 128: 0..127 give
 *  128..255, 128..511 give 255, 512..895 give 0, 896..1023 give 0..127. */
const RANGE_LIMIT = Uint8Array.from({ length: 1024 }, (_, t) => {
  if (t < 128) return 128 + t;
  if (t < 512) return 255;
  if (t < 896) return 0;
  return t - 896;
});

/** One line of the transform, inputs `x0..x7` (natural frequency order), written as the eight sums before descaling
 *  into `sums` (positions 0..7), each `<< CONST_BITS` scaled. */
function lineSums(x: readonly number[], sums: Float64Array): void {
  // Even part.
  let z2 = x[2]!;
  let z3 = x[6]!;
  let z1 = (z2 + z3) * FIX_0_541196100;
  const tmp2e = z1 + z3 * -FIX_1_847759065;
  const tmp3e = z1 + z2 * FIX_0_765366865;
  z2 = x[0]!;
  z3 = x[4]!;
  const tmp0e = (z2 + z3) * 2 ** CONST_BITS;
  const tmp1e = (z2 - z3) * 2 ** CONST_BITS;
  const tmp10 = tmp0e + tmp3e;
  const tmp13 = tmp0e - tmp3e;
  const tmp11 = tmp1e + tmp2e;
  const tmp12 = tmp1e - tmp2e;
  // Odd part.
  let tmp0 = x[7]!;
  let tmp1 = x[5]!;
  let tmp2 = x[3]!;
  let tmp3 = x[1]!;
  z1 = tmp0 + tmp3;
  z2 = tmp1 + tmp2;
  z3 = tmp0 + tmp2;
  let z4 = tmp1 + tmp3;
  const z5 = (z3 + z4) * FIX_1_175875602;
  tmp0 *= FIX_0_298631336;
  tmp1 *= FIX_2_053119869;
  tmp2 *= FIX_3_072711026;
  tmp3 *= FIX_1_501321110;
  z1 *= -FIX_0_899976223;
  z2 *= -FIX_2_562915447;
  z3 = z3 * -FIX_1_961570560 + z5;
  z4 = z4 * -FIX_0_390180644 + z5;
  tmp0 += z1 + z3;
  tmp1 += z2 + z4;
  tmp2 += z2 + z3;
  tmp3 += z1 + z4;
  sums[0] = tmp10 + tmp3;
  sums[7] = tmp10 - tmp3;
  sums[1] = tmp11 + tmp2;
  sums[6] = tmp11 - tmp2;
  sums[2] = tmp12 + tmp1;
  sums[5] = tmp12 - tmp1;
  sums[3] = tmp13 + tmp0;
  sums[4] = tmp13 - tmp0;
}

/** A transform with its own work arrays (one per decode). */
export function createIslowInverseDct(): InverseDct {
  const workspace = new Int32Array(64);
  const inputs = [0, 0, 0, 0, 0, 0, 0, 0];
  const sums = new Float64Array(8);
  return (coefficients, offset, quantization, out) => {
    // Pass 1: columns, from the dequantized coefficients into the workspace.
    for (let column = 0; column < 8; column += 1) {
      for (let row = 0; row < 8; row += 1)
        inputs[row] = coefficients[offset + row * 8 + column]! * quantization[row * 8 + column]!;
      if (inputs.every((value, row) => row === 0 || value === 0)) {
        const dc = inputs[0]! * 2 ** PASS1_BITS;
        for (let row = 0; row < 8; row += 1) workspace[row * 8 + column] = dc;
        continue;
      }
      lineSums(inputs, sums);
      for (let row = 0; row < 8; row += 1) workspace[row * 8 + column] = descale(sums[row]!, CONST_BITS - PASS1_BITS);
    }
    // Pass 2: rows, from the workspace into the samples.
    for (let row = 0; row < 8; row += 1) {
      for (let column = 0; column < 8; column += 1) inputs[column] = workspace[row * 8 + column]!;
      if (inputs.every((value, column) => column === 0 || value === 0)) {
        const sample = RANGE_LIMIT[descale(inputs[0]!, PASS1_BITS + 3) & 1023]!;
        out.fill(sample, row * 8, row * 8 + 8);
        continue;
      }
      lineSums(inputs, sums);
      for (let column = 0; column < 8; column += 1)
        out[row * 8 + column] = RANGE_LIMIT[descale(sums[column]!, CONST_BITS + PASS1_BITS + 3) & 1023]!;
    }
  };
}
