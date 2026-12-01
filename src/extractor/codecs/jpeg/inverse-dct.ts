/** Dequantization, inverse DCT and clamping of one 8 x 8 block (T.81 A.3.3, F.2.1.5), with the integer arithmetic of
 *  the vendored decoder's `quantizeAndInverse`, for byte-identical samples. That arithmetic is poppler's port of
 *  Loeffler, Ligtenberg and Moschytz, "Practical Fast 1-D DCT Algorithms with 11 Multiplications" (ICASSP 1989): a row
 *  pass with 8 fractional bits, a column pass with 12, then a level shift of 128 and a clamp to [0, 255]. Every
 *  intermediate value goes through the same JavaScript operations as there (`>>` truncates to 32 bits, the scratch
 *  array is an Int32Array), so overflows of a malformed stream wrap the same way.
 *  NOT here: where the block's samples go (`component-lines.ts`). */

const COS1 = 4017; // cos(pi/16) x 4096
const SIN1 = 799; // sin(pi/16) x 4096
const COS3 = 3406; // cos(3 pi/16) x 4096
const SIN3 = 2276; // sin(3 pi/16) x 4096
const COS6 = 1567; // cos(6 pi/16) x 4096
const SIN6 = 3784; // sin(6 pi/16) x 4096
const SQRT2 = 5793; // sqrt(2) x 4096
const SQRT1D2 = 2896; // sqrt(2) / 2 x 4096

/** The transform of one block: `coefficients[offset .. offset + 63]` (natural order) times `quantization` (natural
 *  order), written as 64 samples into `out`. */
export type InverseDct = (coefficients: Int16Array, offset: number, quantization: Int32Array, out: Uint8Array) => void;

/** One row (`step` 1) or one column (`step` 8) of the transform, in place, with the fixed-point constants of its pass. */
function transformLine(p: Int32Array, base: number, step: number, pass: PassConstants): void {
  let v0 = (SQRT2 * p[base]! + pass.round) >> pass.shift;
  let v1 = (SQRT2 * p[base + 4 * step]! + pass.round) >> pass.shift;
  let v2 = p[base + 2 * step]!;
  let v3 = p[base + 6 * step]!;
  let v4 = (SQRT1D2 * (p[base + step]! - p[base + 7 * step]!) + pass.round) >> pass.shift;
  let v7 = (SQRT1D2 * (p[base + step]! + p[base + 7 * step]!) + pass.round) >> pass.shift;
  let v5 = p[base + 3 * step]! << pass.oddShift;
  let v6 = p[base + 5 * step]! << pass.oddShift;

  // stage 3
  let t = (v0 - v1 + 1) >> 1;
  v0 = (v0 + v1 + 1) >> 1;
  v1 = t;
  t = (v2 * SIN6 + v3 * COS6 + pass.rotateRound) >> pass.rotateShift;
  v2 = (v2 * COS6 - v3 * SIN6 + pass.rotateRound) >> pass.rotateShift;
  v3 = t;
  t = (v4 - v6 + 1) >> 1;
  v4 = (v4 + v6 + 1) >> 1;
  v6 = t;
  t = (v7 + v5 + 1) >> 1;
  v5 = (v7 - v5 + 1) >> 1;
  v7 = t;

  // stage 2
  t = (v0 - v3 + 1) >> 1;
  v0 = (v0 + v3 + 1) >> 1;
  v3 = t;
  t = (v1 - v2 + 1) >> 1;
  v1 = (v1 + v2 + 1) >> 1;
  v2 = t;
  t = (v4 * SIN3 + v7 * COS3 + 2048) >> 12;
  v4 = (v4 * COS3 - v7 * SIN3 + 2048) >> 12;
  v7 = t;
  t = (v5 * SIN1 + v6 * COS1 + 2048) >> 12;
  v5 = (v5 * COS1 - v6 * SIN1 + 2048) >> 12;
  v6 = t;

  // stage 1
  p[base] = v0 + v7;
  p[base + 7 * step] = v0 - v7;
  p[base + step] = v1 + v6;
  p[base + 6 * step] = v1 - v6;
  p[base + 2 * step] = v2 + v5;
  p[base + 5 * step] = v2 - v5;
  p[base + 3 * step] = v3 + v4;
  p[base + 4 * step] = v3 - v4;
}

interface PassConstants {
  readonly shift: number;
  readonly round: number;
  readonly oddShift: number;
  readonly rotateShift: number;
  readonly rotateRound: number;
  /** The scaling of a line whose seven AC inputs are zero: `(SQRT2 * dc + flatRound) >> flatShift`. */
  readonly flatShift: number;
  readonly flatRound: number;
}

const ROWS: PassConstants = {
  shift: 8,
  round: 128,
  oddShift: 4,
  rotateShift: 8,
  rotateRound: 128,
  flatShift: 10,
  flatRound: 512,
};
const COLUMNS: PassConstants = {
  shift: 12,
  round: 2048,
  oddShift: 0,
  rotateShift: 12,
  rotateRound: 2048,
  flatShift: 14,
  flatRound: 8192,
};

/** Whether the seven inputs after the first of a line are zero. */
function isFlat(p: Int32Array, base: number, step: number): boolean {
  for (let i = 1; i < 8; i += 1) if (p[base + i * step] !== 0) return false;
  return true;
}

function passOver(p: Int32Array, lineStride: number, step: number, pass: PassConstants): void {
  for (let line = 0; line < 8; line += 1) {
    const base = line * lineStride;
    if (isFlat(p, base, step)) {
      const value = (SQRT2 * p[base]! + pass.flatRound) >> pass.flatShift;
      for (let i = 0; i < 8; i += 1) p[base + i * step] = value;
    } else transformLine(p, base, step, pass);
  }
}

/** A transform with its own scratch array (one per decode: the function is not reentrant across decodes). */
export function createInverseDct(): InverseDct {
  const p = new Int32Array(64);
  return (coefficients, offset, quantization, out) => {
    for (let i = 0; i < 64; i += 1) p[i] = coefficients[offset + i]! * quantization[i]!;
    passOver(p, 8, 1, ROWS);
    passOver(p, 1, 8, COLUMNS);
    for (let i = 0; i < 64; i += 1) {
      const sample = 128 + ((p[i]! + 8) >> 4);
      out[i] = sample < 0 ? 0 : sample > 255 ? 255 : sample;
    }
  };
}
