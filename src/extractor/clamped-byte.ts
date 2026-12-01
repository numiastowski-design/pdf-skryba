/** A value stored in an 8-bit clamped array: clamped to [0, 255], rounded half to even (the rounding of
 *  `Uint8ClampedArray`). Read by the `/Decode` mapping (`pdf-image-pixels.ts`). */
export function roundToByte(value: number): number {
  const clamped = Math.min(255, Math.max(0, value));
  const floor = Math.floor(clamped);
  const fraction = clamped - floor;
  if (fraction > 0.5) return floor + 1;
  if (fraction < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}
