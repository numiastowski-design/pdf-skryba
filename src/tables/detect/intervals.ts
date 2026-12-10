/** Interval arithmetic on one axis: merging near or overlapping spans, the length they cover, and the binary search
 *  the grid code uses on sorted lists.
 *  Not here: the tolerance. Each caller passes its own, named and justified where it is used.
 *  Called by: `./vector-grid.ts`, `./intersection-cells.ts`, `./merged-cells.ts`. */

export interface Interval {
  low: number;
  high: number;
}

/** The spans sorted by start, then joined when one starts at most `tolerance` after the previous one ends. */
export const mergeIntervals = (spans: readonly Interval[], tolerance: number): Interval[] => {
  const sorted = [...spans].sort((a, b) => a.low - b.low);
  const merged: Interval[] = [];
  let run: Interval | undefined;
  for (const span of sorted) {
    if (run !== undefined && span.low <= run.high + tolerance)
      run = { low: run.low, high: Math.max(run.high, span.high) };
    else {
      if (run !== undefined) merged.push(run);
      run = { low: span.low, high: span.high };
    }
  }
  if (run !== undefined) merged.push(run);
  return merged;
};

/** Total length covered by possibly overlapping intervals: adding them up would count twice what is painted twice. */
export const measureUnionLength = (intervals: readonly (readonly [number, number])[]): number => {
  let total = 0;
  for (const run of mergeIntervals(
    intervals.map(([lo, hi]) => ({ low: lo, high: hi })),
    0,
  ))
    total += run.high - run.low;
  return total;
};

/** The first index in `[0, length]` whose `predicate` holds, for a predicate that is false then true. */
export function lowerBound(length: number, predicate: (index: number) => boolean): number {
  let low = 0;
  let high = length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (predicate(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}
