/** Interval arithmetic on one axis: merging near or overlapping spans, the length they cover, and the binary search
 *  the grid code uses on sorted lists.
 *  Not here: the tolerance. Each caller passes its own, named and justified where it is used. */

export interface Interval {
  lo: number;
  hi: number;
}

/** The spans sorted by start, then joined when one starts at most `tolerance` after the previous one ends. */
export const mergeIntervals = (spans: readonly Interval[], tolerance: number): Interval[] => {
  const sorted = [...spans].sort((a, b) => a.lo - b.lo);
  const merged: Interval[] = [];
  let run: Interval | undefined;
  for (const span of sorted) {
    if (run !== undefined && span.lo <= run.hi + tolerance) run = { lo: run.lo, hi: Math.max(run.hi, span.hi) };
    else {
      if (run !== undefined) merged.push(run);
      run = { lo: span.lo, hi: span.hi };
    }
  }
  if (run !== undefined) merged.push(run);
  return merged;
};

/** Total length covered by possibly overlapping intervals: adding them up would count twice what is painted twice. */
export const unionLength = (intervals: readonly (readonly [number, number])[]): number => {
  let total = 0;
  for (const run of mergeIntervals(
    intervals.map(([lo, hi]) => ({ lo, hi })),
    0,
  ))
    total += run.hi - run.lo;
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
