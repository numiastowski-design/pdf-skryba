/** The smallest and the largest value over a list, taken with a loop.
 *  Why not `Math.min(...items.map(value))`: a spread passes one argument per item, and a large array can exceed the
 *  engine's argument limit and throw. A hostile page can hold that many points or glyphs, and an exception there would
 *  fail the whole document, so the extent is computed in one pass.
 *  On an empty list the answer is the same as `Math.min` / `Math.max`: `Infinity` / `-Infinity`. */
export function computeMinimum<T>(items: readonly T[], value: (item: T) => number): number {
  let lowest = Number.POSITIVE_INFINITY;
  for (const item of items) {
    const itemValue = value(item);
    if (itemValue < lowest) lowest = itemValue;
  }
  return lowest;
}

export function computeMaximum<T>(items: readonly T[], value: (item: T) => number): number {
  let highest = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const itemValue = value(item);
    if (itemValue > highest) highest = itemValue;
  }
  return highest;
}
