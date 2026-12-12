/** The tracked words of a line: where a producer spaced the letters of ONE word evenly, inside a line whose other words
 *  are set tight (sd-3764044 p2: « peut être » at 0.066 to 0.103 em, cut by a 0.1 em word gap into « p e ut êtr e »).
 *  The selection only, no threshold: each caller hands in its own (`tables/render/cell-words.ts` for a cell's line,
 *  `letter-spacing/pdf-letter-spacing.ts` for a run of the page flow).
 *
 * A TRACKED WORD is a stretch of at least `minGaps` gaps in a row, each over `evenEm` and under `maxEm`, all within
 * `evenEm` of one another (one spacing, the producer's), bounded on each side by a gap wider than the widest of them by
 * more than `evenEm`, or by no gap at all (NaN or outside the list). A tracked word carries its tracking into the word
 * gap too, which is why wider gaps bound it; tight one-letter words with no space glyph (« il y a nous ») give equal gaps
 * as well, but their stretch is bounded by touching letters (« il », « nous »), so it is not one.
 *
 * Stretches are taken left to right, greedily: a gap that would widen the spread past `evenEm` starts the next one.
 */

/** The thresholds of a tracked word, in em, the caller's. */
export interface TrackedWordRules {
  /** At least this many gaps in a row. */
  readonly minGaps: number;
  /** A gap must be over this; the stretch's gaps lie within this of one another; a bound is wider by more than this. */
  readonly evenEm: number;
  /** A gap must be under this. */
  readonly maxEm: number;
}

/** For each gap of `gaps` (in em, NaN where no pair decides), whether it lies inside a tracked word. */
export function findTrackedWordGaps(gaps: readonly number[], rules: TrackedWordRules): boolean[] {
  const isInside = gaps.map(() => false);
  const isTrackingGap = (gap: number): boolean => gap > rules.evenEm && gap < rules.maxEm;
  let start = 0;
  while (start < gaps.length) {
    if (!isTrackingGap(gaps[start]!)) {
      start++;
      continue;
    }
    let low = gaps[start]!;
    let high = low;
    let end = start + 1;
    while (end < gaps.length && isTrackingGap(gaps[end]!)) {
      const gap = gaps[end]!;
      if (Math.max(high, gap) - Math.min(low, gap) > rules.evenEm) break;
      low = Math.min(low, gap);
      high = Math.max(high, gap);
      end++;
    }
    const isBound = (gap: number | undefined): boolean =>
      gap === undefined || Number.isNaN(gap) || gap > high + rules.evenEm;
    if (end - start >= rules.minGaps && isBound(gaps[start - 1]) && isBound(gaps[end]))
      for (let k = start; k < end; k++) isInside[k] = true;
    start = end;
  }
  return isInside;
}
