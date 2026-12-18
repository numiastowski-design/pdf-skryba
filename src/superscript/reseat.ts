/** A raised, smaller run belongs to the line below it, a lowered, smaller one to the line above it. The page flow reads
 *  it here (`lines/pdf-lines.ts`, through `./index.ts`); the table cells keep their own reading and thresholds
 *  (`tables/`).
 *  Not here: the thresholds (`./rules.ts`), the `sup` mark of a line (`./raised-call.ts`), the line grouping itself
 *  (`layout/baseline-lines.ts`), the lone list marker (`lists/list-marker-reseat.ts`). */
import { applyMoves, isBlankText, type Move } from "../layout";
import {
  LEADING_CALL_GAP_EM,
  ORDINAL_SUFFIX,
  ORDINAL_TOUCH_EM,
  SUBSCRIPT_MAX_DROP_EM,
  SUBSCRIPT_MAX_SIZE_RATIO,
  SUPERSCRIPT_MAX_RISE_EM,
  SUPERSCRIPT_MAX_SIZE_RATIO,
} from "./rules";
import { isFamilyNoteNumber, isFamilyTrailingCall } from "./families";
import { wholeRunsOf } from "./whole-runs";

/** The thresholds a reseating reads. A caller with its own reading (the table cells, `tables/render/rules.ts`) passes its own
 *  copies, so tuning one never moves the other; the page flow takes `PAGE_FLOW_RESEAT` (this module's `./rules.ts`). */
export interface ReseatRules {
  readonly superscriptMaxSizeRatio: number;
  readonly superscriptMaxRiseEm: number;
  readonly leadingCallGapEm: number;
  readonly subscriptMaxSizeRatio: number;
  readonly subscriptMaxDropEm: number;
  /** How far past the host's right edge (em x host size) an item may start and still follow it; 0 = inside the host's span. */
  readonly trailingGapEm: number;
  /** How far past the host's right edge an ORDINAL SUFFIX may start when the host ends with a digit (`./rules.ts`). */
  readonly ordinalTouchEm: number;
  /** Whether the note-number families (`./families/index.ts`) may also take a number before the line: the page flow's. */
  readonly noteNumberFamilies: boolean;
  /** The white, in em of the item's own size, under which two items of one size are one run and move together
   *  (`./whole-runs.ts`): a caller whose items are single glyphs. Absent, each item is judged alone: the page flow's
   *  items are runs already. */
  readonly wholeRunGapEm?: number;
}

/** The page flow's reseating: this module's own thresholds, no trailing reach. */
export const PAGE_FLOW_RESEAT: ReseatRules = {
  superscriptMaxSizeRatio: SUPERSCRIPT_MAX_SIZE_RATIO,
  superscriptMaxRiseEm: SUPERSCRIPT_MAX_RISE_EM,
  leadingCallGapEm: LEADING_CALL_GAP_EM,
  subscriptMaxSizeRatio: SUBSCRIPT_MAX_SIZE_RATIO,
  subscriptMaxDropEm: SUBSCRIPT_MAX_DROP_EM,
  trailingGapEm: 0,
  ordinalTouchEm: ORDINAL_TOUCH_EM,
  noteNumberFamilies: true,
};

/** What the rule reads of a run: its box and its text size (the page flow carries `fontSize`, a table glyph its
 *  `height`). */
export interface SuperscriptReading {
  x: number;
  y: number;
  width: number;
  /** When known: a blank run is never moved by the subscript rule (a small space glyph under a heading carries no
   *  subscript; moving it only added a trailing space to the heading). */
  text?: string;
}

/** A host line's horizontal span, by loops (a hostile line of 100k items would overflow a spread). */
const measureHostExtent = <T extends SuperscriptReading>(host: readonly T[]): { left: number; right: number } => {
  let left = Infinity;
  let right = -Infinity;
  for (const item of host) {
    left = Math.min(left, item.x);
    right = Math.max(right, item.x + item.width);
  }
  return { left, right };
};

/** The text of a host line's rightmost item. */
const lastTextOf = <T extends SuperscriptReading>(host: readonly T[]): string => {
  let last: T | undefined;
  for (const item of host) if (last === undefined || item.x + item.width > last.x + last.width) last = item;
  return last?.text ?? "";
};

/** The host size under a candidate is that of the text BENEATH it, not the tallest glyph of the line. A drop cap
 *  « C' » of 36 pt made its whole visual line (a visual line crosses the page, other columns included) a host of
 *  36 pt, and the two body lines above its baseline (9 pt, 19 and 10 pt higher) passed for its superscripts. The items
 *  of the host that overlap the candidate horizontally decide; a call that opens its line, before the first item,
 *  takes the nearest item's size. */
const findSizeUnder = <T extends SuperscriptReading>(
  item: SuperscriptReading,
  host: readonly T[],
  sizeOf: (item: T) => number,
): number => {
  const right = item.x + item.width;
  // The item that covers the most of the candidate decides: a drop cap's box touches the word that follows it by a point.
  const measureOverlap = (hostItem: T): number =>
    Math.min(right, hostItem.x + hostItem.width) - Math.max(item.x, hostItem.x);
  const beneath = host.filter((hostItem) => measureOverlap(hostItem) > 0);
  if (beneath.length > 0)
    return sizeOf(
      beneath.reduce((best, hostItem) => (measureOverlap(hostItem) > measureOverlap(best) ? hostItem : best)),
    );
  const measureGap = (hostItem: T): number =>
    hostItem.x >= right ? hostItem.x - right : item.x - (hostItem.x + hostItem.width);
  return sizeOf(host.reduce((best, hostItem) => (measureGap(hostItem) < measureGap(best) ? hostItem : best)));
};

/** The page flow's reseating, with this module's own thresholds (`PAGE_FLOW_RESEAT`): the rules never leave the module,
 *  and no family takes them by forgetting to pass its own (11/12/2026, the review of the seal lot). */
export const reseatPageSuperscripts = <T extends SuperscriptReading>(
  groups: T[][],
  sizeOf: (item: T) => number,
): T[][] => reseatSuperscripts(groups, sizeOf, PAGE_FLOW_RESEAT);

/** Moves each raised, smaller item onto the line below and each lowered, smaller item onto the line above it. Decided
 *  against the ORIGINAL grouping, applied afterwards: a reseated item never travels twice. `sizeOf` is the item's text size in points.
 *  `rules`: the caller's own thresholds (the cells', `tables/render/rules.ts#CELL_RESEAT`). */
export const reseatSuperscripts = <T extends SuperscriptReading>(
  groups: T[][],
  sizeOf: (item: T) => number,
  rules: ReseatRules,
): T[][] => {
  const { trailingGapEm } = rules;
  // The host is the line the item sits over, not the next one of the list: on a page of several columns the lines
  // interleave in y order, and the line after a note call is often another column's. The lines below (above for a
  // subscript) are walked and the first one within reach that contains the item wins.
  // Written limit: a wide line of another column, within reach and containing the call, would take it; "nearest
  // first" bounds that risk.
  const extents = groups.map((host) => ({ baseline: host[0]!.y, ...measureHostExtent(host) }));
  // An ordinal suffix just past a host that ends with a digit (`./rules.ts#ORDINAL_SUFFIX`).
  // A note call touching the end of a line that ends with a word is a family's (`./families/note-call-touching-line-end.ts`).
  const endsWithDigit = groups.map((host) => /\d\s*$/u.test(lastTextOf(host)));
  const followsNumber = (item: SuperscriptReading, hostIndex: number, hostSize: number): boolean => {
    const { right } = extents[hostIndex]!;
    return (
      endsWithDigit[hostIndex] === true &&
      ORDINAL_SUFFIX.test(item.text ?? "") &&
      item.x >= right &&
      item.x - right <= rules.ordinalTouchEm * hostSize
    );
  };
  const touchesLineEnd = (item: SuperscriptReading, hostIndex: number, hostSize: number): boolean =>
    rules.noteNumberFamilies &&
    isFamilyTrailingCall({
      text: (item.text ?? "").trim(),
      gapEm: (item.x - extents[hostIndex]!.right) / hostSize,
      hostEndsWithDigit: endsWithDigit[hostIndex] === true,
    });
  // A number a family reads before its note (its size and its rise are the family's own, `./families/index.ts`).
  const isFamilyNumber = (item: SuperscriptReading, size: number, hostIndex: number, hostSize: number): boolean => {
    const { left, baseline } = extents[hostIndex]!;
    return (
      rules.noteNumberFamilies &&
      isFamilyNoteNumber({
        text: (item.text ?? "").trim(),
        gapEm: (left - (item.x + item.width)) / hostSize,
        sizeRatio: size / hostSize,
        riseEm: (item.y - baseline) / hostSize,
      })
    );
  };
  const isOverHost = (item: SuperscriptReading, hostIndex: number, gap: number, hostSize: number): boolean => {
    const { left, right } = extents[hostIndex]!;
    // A number that opens its note ends just before the line's left edge (`LEADING_CALL_GAP_EM`); a call that
    // follows it starts inside, or just past its right edge for a cell (`trailingGapEm`).
    const itemRight = item.x + item.width;
    const gapEm = (left - itemRight) / hostSize;
    const isNoteNumber = itemRight <= left && gapEm <= rules.leadingCallGapEm;
    return isNoteNumber || (item.x > left && item.x < right + gap * hostSize);
  };
  // COST: the cheap height test comes first, and the walk stops once no further line can host the item: with the lines
  // top to bottom (checked, not assumed), the distance only grows, and no host is taller than the tallest item of the
  // page.
  let tallest = 0;
  for (const group of groups) for (const item of group) tallest = Math.max(tallest, sizeOf(item));
  const isTopToBottom = extents.every((extent, i) => i === 0 || extent.baseline <= extents[i - 1]!.baseline);
  const findHostBelow = (groupIndex: number, item: SuperscriptReading, size: number): number | undefined => {
    for (let hostIndex = groupIndex + 1; hostIndex < groups.length; hostIndex++) {
      const { baseline } = extents[hostIndex]!;
      if (isTopToBottom && item.y - baseline > rules.superscriptMaxRiseEm * tallest) break;
      if (!(item.y > baseline)) continue;
      const hostSize = findSizeUnder(item, groups[hostIndex]!, sizeOf);
      if (!(item.y - baseline <= rules.superscriptMaxRiseEm * hostSize)) continue;
      if (isFamilyNumber(item, size, hostIndex, hostSize)) return hostIndex;
      if (!(size <= rules.superscriptMaxSizeRatio * hostSize)) continue;
      if (
        isOverHost(item, hostIndex, trailingGapEm, hostSize) ||
        followsNumber(item, hostIndex, hostSize) ||
        touchesLineEnd(item, hostIndex, hostSize)
      )
        return hostIndex;
    }
    return undefined;
  };
  const findHostAbove = (groupIndex: number, item: SuperscriptReading, size: number): number | undefined => {
    for (let hostIndex = groupIndex - 1; hostIndex >= 0; hostIndex--) {
      const { baseline } = extents[hostIndex]!;
      if (isTopToBottom && baseline - item.y > rules.subscriptMaxDropEm * tallest) break;
      if (!(item.y < baseline)) continue;
      const hostSize = findSizeUnder(item, groups[hostIndex]!, sizeOf);
      if (!(baseline - item.y <= rules.subscriptMaxDropEm * hostSize)) continue;
      if (!(size <= rules.subscriptMaxSizeRatio * hostSize)) continue;
      if (isOverHost(item, hostIndex, trailingGapEm, hostSize)) return hostIndex;
    }
    return undefined;
  };

  const moves: Move<T>[] = [];
  // Decided on the run, applied to each of its items: a run of one item is that item.
  const runs = groups.map((group) => wholeRunsOf(group, sizeOf, rules.wholeRunGapEm));
  const claimed = new Set<T>();
  for (const [groupIndex, groupRuns] of runs.entries()) {
    for (const { box, size, items } of groupRuns) {
      const to = findHostBelow(groupIndex, box, size);
      if (to === undefined) continue;
      for (const item of items) {
        moves.push({ from: groupIndex, to, item });
        claimed.add(item);
      }
    }
  }
  for (const [groupIndex, groupRuns] of runs.entries()) {
    for (const { box, size, items } of groupRuns) {
      if (claimed.has(items[0]!) || isBlankText(box.text)) continue;
      const to = findHostAbove(groupIndex, box, size);
      if (to === undefined) continue;
      for (const item of items) moves.push({ from: groupIndex, to, item });
    }
  }
  return applyMoves(groups, moves);
};
