/** The glyphs a text run paints, picked from a page's glyphs by position: same baseline, inside the run's width.
 *  NOT here: reading the glyphs (`extractor/glyph-positions.ts`) nor what a caller does with them (links:
 *  `extractor/pdf-links.ts`; letter-spaced runs: `extractor/pdf-letter-spacing.ts`).
 *
 * ONE SELECTION, TWO WINDOWS. Both callers pick the glyphs on the run's baseline (|dy| < 0.25 em, found by bisection
 * on a list sorted by `y`) and then cut them by `x`. They cut differently on purpose:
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
 * caller names its own.
 *
 * Ties: glyphs at exactly the same `x` keep the order of the `y`-sorted list (a stable sort), not the page's order.
 */

import type { GlyphFragment } from "./glyph-positions";

export interface GlyphWindowOptions {
  /** Which point of the glyph must fall in the run's width: its centre (`x + width / 2`, run edges inclusive) or its
   *  start (`x`, right edge exclusive). */
  readonly anchor: "centre" | "start";
  /** Slack left of `run.x`, in em: the glyph may start this far before the run (`start` anchor only). */
  readonly leftSlackEm: number;
  /** Cut from the run's right edge, in em: the last `rightTrimEm` of the run belong to the next run (`start` anchor
   *  only). */
  readonly rightTrimEm: number;
}

/** The window of a link: the glyph centre inside the run's box. */
export const CENTRE_WINDOW: GlyphWindowOptions = { anchor: "centre", leftSlackEm: 0, rightTrimEm: 0 };

/** The window of letter-spacing: the glyph start from 0.25 em before the run to 0.1 em before its end. */
export const START_WINDOW: GlyphWindowOptions = { anchor: "start", leftSlackEm: 0.25, rightTrimEm: 0.1 };

/** `glyphs` sorted by `y` (stable): the list `glyphsOfRun` bisects. The caller filters (spaces in or out) first. */
export const sortedByBaseline = (glyphs: readonly GlyphFragment[]): GlyphFragment[] =>
  [...glyphs].sort((a, b) => a.y - b.y);

/** The glyphs of a run, left to right. `byY` is sorted by `y` (`sortedByBaseline`). Same baseline: |dy| < 0.25 em. */
export const glyphsOfRun = (
  run: { readonly x: number; readonly y: number; readonly width: number; readonly fontSize: number },
  byY: readonly GlyphFragment[],
  options: GlyphWindowOptions,
): GlyphFragment[] => {
  const em = Math.max(run.fontSize, 1);
  const baselineReach = 0.25 * em;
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
