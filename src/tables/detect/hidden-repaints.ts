/** Invisible repaints: a filled rectangle ENTIRELY CONTAINED (within a tolerance on each edge) in a STRICTLY larger filled rectangle
 *  of the SAME colour changes no pixel, so its edges are not row boundaries. Word repaints a cell background in one band per
 *  text line; the band edges would otherwise vote and cut a wrapped word. Strictly larger means a greater area: two identical
 *  fills abstain (neither is hidden), and a different colour is a real, visible background.
 *  A repaint also SPANS its container's width: the container is at most 2 x `maxInsetPt` wider (left plus right insets, so a band
 *  touching one side still counts). A same-colour nested cell shading far narrower than its frame stays visible: its edges are
 *  the only row structure of the form.
 *  PAINTING ORDER: the list order is the painting order (ISO 32000-1 §8.2: later marks paint over earlier ones). The inner fill
 *  is hidden only when no fill of ANOTHER colour, painted BETWEEN the two, overlaps it (that fill would sit on top of the
 *  container and under the band: the band would be visible). No hidden fill of the measured corpus had such an intervening
 *  fill; this guard carries that very criterion. A fill of another colour painted after both covers the band and changes
 *  nothing.
 *  Moved into the tables from `layout/` on 11/12/2026 (counter-review): only the table detector applies it.
 *  WRITTEN LIMIT: the between-guard is symmetric in paint order, so a band painted FIRST, overlapped by another colour, then
 *  covered whole by its same-colour container, is kept visible although nothing of it shows. That is the conservative side
 *  (a kept edge is the behaviour without the rule); no such order exists in the measured corpus (containers paint first).
 *  WRITTEN LIMIT: containment is tested on axis-aligned boxes, and the caller matches horizontals by exact y1 === y2 as the
 *  path recorder emits them; rotated or skewed fills are unmeasured. There the rule silently does nothing, which is the
 *  behaviour without the rule.
 *  A repaint also covers most of its container: inner width / container width must reach `minWidthRatio`, or the tick mark of a
 *  small round swatch (3.4 pt in 13.7, ratio 0.25) would pass the absolute inset test.
 *  Not here: the three call bounds (`REPAINT_CONTAINMENT_LIMIT_PT`, `REPAINT_MAX_INSET_PT`, `REPAINT_WIDTH_RATIO_LIMIT`), which live
 *  with their caller in `tables/detect/pdf-table-detector.ts` with their populations; the removal of the edges (the caller drops the
 *  segments of the fills this returns). The two cost caps live here. */

/** A painted rectangle with its colour ("#rrggbb"). The detector's filled rectangle extends it. */
export interface PaintedBox {
  color: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

const computeArea = (box: PaintedBox): number => (box.xMax - box.xMin) * (box.yMax - box.yMin);

/** Cost cap per same-colour group (starting value to calibrate): the quadratic scan is skipped for a group past this size.
 *  Populations: real Word repaint bands measured at most about 134 fills of one colour on one page; the risk population is a
 *  vector-heavy page (a map, a chart) with thousands of same-colour fills, none a repaint. */
export const HIDDEN_REPAINT_GROUP_LIMIT = 512;

/** Page-level companion of the group cap: the order guard scans the WHOLE paint list between two indices, so a page with
 *  few same-colour fills among tens of thousands of mixed fills would still blow up. Past this total, the page is skipped
 *  whole, the behaviour without the rule. Word pages measured: a few hundred fills. */
export const HIDDEN_REPAINT_PAGE_LIMIT = 4096;

const overlaps = (a: PaintedBox, b: PaintedBox): boolean =>
  Math.min(a.xMax, b.xMax) > Math.max(a.xMin, b.xMin) && Math.min(a.yMax, b.yMax) > Math.max(a.yMin, b.yMin);

/** Smallest index of `sorted` (ascending) strictly greater than `value`, or `sorted.length`. */
const findFirstAbove = (sorted: readonly number[], value: number): number => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! > value) high = middle;
    else low = middle + 1;
  }
  return low;
};

/** Is `inner` a repaint of `outer`'s shape: inside it within `tolerancePt` on every edge, at most `2 * maxInsetPt`
 *  narrower, and at least `minWidthRatio` as wide? */
const isRepaintOf = (
  inner: PaintedBox,
  outer: PaintedBox,
  tolerancePt: number,
  maxInsetPt: number,
  minWidthRatio: number,
): boolean =>
  outer.xMax - outer.xMin - (inner.xMax - inner.xMin) <= 2 * maxInsetPt &&
  (inner.xMax - inner.xMin) / (outer.xMax - outer.xMin) >= minWidthRatio &&
  inner.xMin >= outer.xMin - tolerancePt &&
  inner.xMax <= outer.xMax + tolerancePt &&
  inner.yMin >= outer.yMin - tolerancePt &&
  inner.yMax <= outer.yMax + tolerancePt;

/** Is one of the ascending paint indices `sortedIndices` strictly between the two paint positions `a` and `b`? */
const isPaintedBetween = (sortedIndices: readonly number[], a: number, b: number): boolean => {
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  const firstAfterLow = findFirstAbove(sortedIndices, low);
  return firstAfterLow < sortedIndices.length && sortedIndices[firstAfterLow]! < high;
};

/** The fills of `fills` that hide under another: contained in a strictly larger fill of the same colour within `tolerancePt`
 *  on every edge, at most `2 * maxInsetPt` narrower and at least `minWidthRatio` as wide, with no fill of another colour painted
 *  between the two that overlaps it. The container itself is never in the result. Pure.
 *  It works on indices, the index in `fills` being the paint order. The result is a set of boxes, so a caller passing one object
 *  at two paint positions gets one shared verdict.
 *  COST: the order guard is built once per inner candidate, lazily: the ascending paint indices of the other-colour fills that
 *  overlap it, then a binary search per candidate container (« is one strictly between the two indices »). That is
 *  O(group x page + pairs x log) instead of O(pairs x page), which could still reach about 10^9 operations under the caps
 *  (nested containers plus intervening fills that defeat the early exit). */
export function findHiddenRepaintFills(
  fills: readonly PaintedBox[],
  tolerancePt: number,
  maxInsetPt: number,
  minWidthRatio: number,
): Set<PaintedBox> {
  if (fills.length > HIDDEN_REPAINT_PAGE_LIMIT) return new Set<PaintedBox>();
  const hidden = new Set<PaintedBox>();
  const fillIndicesByColor = new Map<string, number[]>();
  fills.forEach((fill, index) => {
    const group = fillIndicesByColor.get(fill.color);
    if (group === undefined) fillIndicesByColor.set(fill.color, [index]);
    else group.push(index);
  });
  /** Ascending paint indices of the fills of another colour that overlap `fills[innerIndex]`. */
  const findOtherColorOverlaps = (innerIndex: number): number[] => {
    const inner = fills[innerIndex]!;
    const overlapping: number[] = [];
    fills.forEach((other, index) => {
      if (other.color !== inner.color && overlaps(other, inner)) overlapping.push(index);
    });
    return overlapping;
  };
  for (const group of fillIndicesByColor.values()) {
    // A vector-heavy page (a map, a chart export) can paint tens of thousands of same-colour fills that are not Word
    // repaint bands. Past the cap the group is skipped whole, the behaviour without the rule.
    if (group.length > HIDDEN_REPAINT_GROUP_LIMIT) continue;
    const sorted = [...group].sort((a, b) => computeArea(fills[b]!) - computeArea(fills[a]!));
    sorted.forEach((innerIndex, position) => {
      const inner = fills[innerIndex]!;
      const innerArea = computeArea(inner);
      let otherColorOverlaps: number[] | undefined;
      for (let j = 0; j < position; j += 1) {
        const outerIndex = sorted[j]!;
        const outer = fills[outerIndex]!;
        if (computeArea(outer) <= innerArea) break;
        if (!isRepaintOf(inner, outer, tolerancePt, maxInsetPt, minWidthRatio)) continue;
        otherColorOverlaps ??= findOtherColorOverlaps(innerIndex);
        if (isPaintedBetween(otherColorOverlaps, innerIndex, outerIndex)) continue;
        hidden.add(inner);
        break;
      }
    });
  }
  return hidden;
}
