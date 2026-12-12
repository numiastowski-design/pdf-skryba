/** The glyphs a text run paints, picked from a page's glyphs by position: same baseline, inside the run's width.
 *  NOT here: reading the glyphs (`extractor/glyph-positions.ts`) nor what a caller does with them (links:
 *  `links/pdf-links.ts`; letter-spaced runs: `letter-spacing/pdf-letter-spacing.ts`).
 *
 * ONE SELECTION, TWO WINDOWS. Both callers pick the glyphs on the run's baseline (|dy| < `baselineEm`, found by
 * bisection on a list sorted by `y`) and then cut them by `x`. They cut differently on purpose:
 *
 *  - A LINK (`anchor: "centre"`) asks which glyph a rectangle covers, so the glyph belongs to the run when its CENTRE
 *    lies in [run.x, run.x + width]. Space glyphs are left out of the list by the caller: no run character is placed
 *    on one.
 *  - LETTER-SPACING (`anchor: "start"`) rebuilds the run's text, spaces included, to find word cuts again, so the
 *    list keeps the space glyphs and the glyph belongs to the run when it STARTS in
 *    [run.x - 0.25 em, run.x + width - 0.1 em). A space run may follow the word at a zero gap, so its first glyph
 *    starts exactly at the word's end: the last 0.1 em is the NEXT run's. A centre would take it in.
 *
 * The two windows read space and edge glyphs differently, so merging them would change one of the two outputs: each
 * caller names its own, in its own module (11/12/2026: `CENTRE_WINDOW` in `links/pdf-links.ts`, `START_WINDOW` in
 * `letter-spacing/pdf-letter-spacing.ts`, the baseline reach in each). This file holds the selection only, no threshold.
 *
 * Ties: glyphs at exactly the same `x` keep the order of the `y`-sorted list (a stable sort), not the page's order.
 */

import type { GlyphFragment } from "../extractor/glyph-positions";

export interface GlyphWindowOptions {
  /** How far off the run's baseline a glyph may stand and still be on it, in em. */
  readonly baselineEm: number;
  /** Which point of the glyph must fall in the run's width: its centre (`x + width / 2`, run edges inclusive) or its
   *  start (`x`, right edge exclusive). */
  readonly anchor: "centre" | "start";
  /** Slack left of `run.x`, in em: the glyph may start this far before the run (`start` anchor only). */
  readonly leftSlackEm: number;
  /** Cut from the run's right edge, in em: the last `rightTrimEm` of the run belong to the next run (`start` anchor
   *  only). */
  readonly rightTrimEm: number;
  /** The most glyphs the baseline band may hold: past it, the window abstains and gives no glyph. The band is scanned
   *  across the whole page width before the cut by `x`, so without a bound a page of 100 000 glyphs on one baseline,
   *  cut into short runs, costs runs × band (review of 12/12/2026). Each caller names its own. */
  readonly maxBandGlyphs: number;
}

/** `glyphs` sorted by `y` (stable): the list `findRunGlyphs` bisects. The caller filters (spaces in or out) first. */
export const sortByBaseline = (glyphs: readonly GlyphFragment[]): GlyphFragment[] =>
  [...glyphs].sort((a, b) => a.y - b.y);

/** The glyphs of a run, left to right. `byY` is sorted by `y` (`sortByBaseline`). Same baseline: |dy| < `baselineEm`. */
export const findRunGlyphs = (
  run: { readonly x: number; readonly y: number; readonly width: number; readonly fontSize: number },
  byY: readonly GlyphFragment[],
  options: GlyphWindowOptions,
): GlyphFragment[] => {
  const em = Math.max(run.fontSize, 1);
  const baselineReach = options.baselineEm * em;
  const found: GlyphFragment[] = [];
  const right = run.x + run.width;
  const startFrom = run.x - options.leftSlackEm * em;
  const startBefore = right - options.rightTrimEm * em;
  const isInWindow = (glyph: GlyphFragment): boolean => {
    if (options.anchor !== "centre") return glyph.x >= startFrom && glyph.x < startBefore;
    const centreX = glyph.x + glyph.width / 2;
    return centreX >= run.x && centreX <= right;
  };
  const first = findFirstAbove(byY, run.y - baselineReach);
  for (let index = first; index < byY.length && byY[index]!.y < run.y + baselineReach; index++) {
    if (index - first >= options.maxBandGlyphs) return [];
    const glyph = byY[index]!;
    if (isInWindow(glyph)) found.push(glyph);
  }
  return found.sort((a, b) => a.x - b.x);
};

/** The index of the first glyph of `byY` (sorted by `y`) whose `y` is above `floor`, by bisection. */
function findFirstAbove(byY: readonly GlyphFragment[], floor: number): number {
  let low = 0;
  let high = byY.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (byY[middle]!.y <= floor) low = middle + 1;
    else high = middle;
  }
  return low;
}
