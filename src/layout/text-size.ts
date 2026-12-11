/** The document's dominant body size, the normaliser that turns a threshold in points into a threshold in multiples
 *  of the text itself.
 *  Not here: the thresholds that use it, such as the gutter (`columns/column-discriminant.ts`), the heading rule
 *  (`headings/heading-sizes.ts`) and the wrapped-cell text (`tables/render/cell-text.ts`). */

import type { Fragment } from "doc-ir/internal";
import { findMode, roundToStep } from "../util";

/**
 * The dominant body size, the normaliser of the typographic thresholds: a threshold in absolute points, calibrated
 * on one generator, encodes that generator; one in multiples of the body size adapts to any source.
 *
 * The height, not the width of a character. Tried then dropped: the median character width, which varies too much
 * between documents and moves the threshold's fragility into the normaliser. The height gives a mode that most of
 * the document's characters share.
 * Weighted by characters, never by fragments: counting fragments would elect the most fragmented size.
 * Heights are rounded to the caller's `sizeStep` first (the quarter point): one body size comes out as 6.499 and 6.501, and two neighbouring
 * classes would share the mode.
 * Returns `undefined` when nothing is measurable: the caller keeps its absolute fallback.
 */
export function findDominantTextSize(fragments: readonly Fragment[], sizeStep: number): number | undefined {
  const characterCountBySize = new Map<number, number>();
  for (const fragment of fragments) {
    const characterCount = fragment.text.replace(/\s/g, "").length;
    if (characterCount === 0 || !(fragment.height > 0)) continue;
    const size = roundToStep(fragment.height, sizeStep);
    characterCountBySize.set(size, (characterCountBySize.get(size) ?? 0) + characterCount);
  }
  // On an exact tie the smallest size wins: the body is smaller than the headings, and the output must not depend
  // on the order of the table (same input, same bytes).
  return findMode(characterCountBySize, "smallest");
}
