/** A raised, smaller run belongs to the line below it, a lowered, smaller one to the line above it: the one rule the page
 *  flow (`extractor/pdf-lines.ts`) and the table cells (`./cell-text.ts`) share, so a footnote call or a chemical
 *  subscript is read the same way in both.
 *  Not here: the line grouping itself (`./fragment-cells.ts`, `extractor/pdf-lines.ts#groupItemsIntoLines`), nor the `sup`
 *  mark of the page flow (`extractor/pdf-lines.ts#isRaisedCall`; a table cell says it through `./cell-text.ts#CellLine.raised`). */
import { BULLET } from "./list";
import { findMode } from "./mode";

/**
 * A SUPERSCRIPT BELONGS TO ITS LINE.
 *
 * A superscript sits on its own baseline, a third of a body above the line it belongs to, further than
 * `SAME_LINE_TOLERANCE`, so it would become a line of its own, published somewhere else. Measured without this rule:
 * « Release: 18 » + « September 2020 » on one line and « th » as the paragraph ABOVE it; the same shape for
 * « 81 saison », « 3 Tuesday of May », « XXI siècle ». Worse, a raised « es » landed within 0.45 pt of an unrelated
 * line of the left column and was published as « Pour tester l'alarme es »: one character torn off its word, and a
 * word nobody can search.
 *
 * TWO READINGS, AND BOTH SEPARATE ON THEIR OWN. Every item of every French or English corpus PDF that sits above the
 * line below it, inside that line's horizontal span (225 items):
 *  - superscripts (6 items, 5 documents): size 0.630–0.727 of the host line's, baseline raised 0.272–0.370 of it;
 *  - everything else (219): size 0.909 of the host's and above, raised 0.500 and above.
 * Empty intervals: 0.727–0.909 on the size, 0.370–0.500 on the rise. Starting values to calibrate, both required: two
 * independent readings must agree.
 *
 * A LENGTH CAP WAS NOT WRITTEN, although all six are one or two characters: there is no second population for it
 * here, and the size alone already sorts the 225. `item.x > left` is not a threshold but the definition: a superscript
 * FOLLOWS something on its line, and this also keeps the host line's `y`, read from its leftmost item.
 *
 * WHAT ELSE MOVES, measured on the whole French and English corpus: five documents, six places, nothing else. Two of
 * the six also close a cut the lost character was making: a page becomes one paragraph instead of three, and a line
 * becomes the heading it is drawn as. The sixth pays for it: a left-column sentence and a right-column line are then
 * consecutive lines and join into one paragraph, because the raised « e » no longer sits between them. That page is a
 * known two-column interleaving; no letter is lost.
 *
 * THE MARK: in the page flow the raised item is a `sup` inline (`extractor/pdf-lines.ts#isRaisedCall`),
 * « 18<sup>th</sup> », so that « Money2. » reads « Money 2. » for a search. In a table cell the text keeps the call on
 * the baseline, « 18th », and `CellLine.raised` tells the renderer which glyphs are calls.
 */
export const SUPERSCRIPT_MAX_SIZE_RATIO = 0.8;
export const SUPERSCRIPT_MAX_RISE_EM = 0.6;
/** A raised item is a superscript from this rise (× the host's size). Starting value to calibrate: the six measured superscripts rise 0.272 to 0.370; an item that rises less shares the line's baseline (`SAME_LINE_TOLERANCE`, 1 pt). */
export const SUPERSCRIPT_MIN_RISE_EM = 0.2;
/** CELLS ONLY (`./cell-text.ts` passes it to `reseatSuperscripts`): a call that ENDS its host line (« m² », « 4² » alone in
 *  a cell) starts at or just after the host's right edge, not inside it, so it is reseated when it starts within this many em
 *  (x the host's size) past that edge. The page flow keeps 0: there, a small raised value of the next column of a tight grid not
 *  rebuilt would join the line. Starting value to calibrate: the population of calls ending their line (gap past the edge) and
 *  the population of unrelated raised small items just past a line's end are not measured yet. */
export const TRAILING_CALL_GAP_EM = 0.3;
/** THE OTHER SIDE: a note NUMBER opens its note at the foot of a column, a small raised digit that ENDS just before the
 *  line's left edge. Measured on 25 numbers of one document: the white between the number's right edge and its note is
 *  0.13 to 0.16 em of the note's size. Such a number is reseated onto the line it opens, in every flow: it is then the
 *  line's first item, so `isRaisedCall` does not mark it `sup`, and the page reads « 1 The Commission notes… ». The
 *  nearest foreign raised item before a line's start is the previous column's end, a gutter away
 *  (`./gutter.ts#MIN_GUTTER_PT`, 8 pt: 0.9 em at a 9 pt body, 1.1 em at 7 pt). THE TWO POPULATIONS THE VALUE SITS
 *  BETWEEN: the 25 measured note numbers, 0.13 to 0.16 em; and the guard of `pdf-superscript.fixtures.test.ts`, a raised
 *  smaller letter 0.30 em before a line that « follows nothing » and stays alone (synthetic; a first value of 0.3 took
 *  it, and the test said so). Starting value to calibrate. */
export const LEADING_CALL_GAP_EM = 0.2;

/**
 * A SUBSCRIPT BELONGS TO ITS LINE TOO: the mirror of the rule above.
 *
 * On a page of a two-column table, the « 2 » of « CO2 », « N2 », « H2O » is a run at 6.96 pt on a body of 11.04 pt,
 * its baseline 1.6 pt BELOW the line's, more than `SAME_LINE_TOLERANCE` (1 pt), so it would become a line of its own,
 * published elsewhere (« composée de N, CO et HO … 222 »): letters torn off their formula, a word nobody can find.
 *
 * TWO READINGS, measured as for the superscripts: every non-blank item of every French or English corpus PDF (8 774
 * items) that sits BELOW the line above it, inside that line's horizontal span, after the baseline grouping:
 *  - subscripts (22 items, ONE document, four pages): size 0.630 of the host line's, baseline lowered 0.141 of it (the
 *    « 2 » of CO2, N2, H2O, and a « 3 », two « 4 »);
 *  - everything else (8 752): lowered 0.192 em and more. Between 0.192 and 0.2: sizes 0.909 and 1.000 (table values).
 *    Past 0.2: small items too, 0.651 at 0.229–0.265 (table footnote calls « 3 » and « (1) »), 0.830 at 0.240 (a
 *    banner), then 0.389 and more.
 * Empty intervals: 0.141–0.192 on the drop; 0.630–0.909 on the size among the items lowered 0.2 em or less. The size
 * alone does not separate (the small items above are 0.23–0.27 em lower): the drop does, so both are required.
 * Starting values to calibrate; ONE document is a thin population, to reopen the day another one shows another depth.
 *
 * `item.x > left` and `item.x < right + trailingGapEm * hostSize` as for the superscript: a subscript FOLLOWS something
 * of its line. A subscript at the start of its line is not moved (nothing to hang it on).
 *
 * WHAT ELSE MOVES, measured on the published text of the whole French and English corpus before and after: the four
 * pages of that document, nothing else. A blank run is never moved: without that guard a space glyph joined the
 * heading above and added a trailing space.
 *
 * WHAT IS NOT DONE: no `sub` mark; « CO2 » is published on the baseline, like « 18th » for the superscript.
 */
const SUBSCRIPT_MAX_SIZE_RATIO = 0.8;
const SUBSCRIPT_MAX_DROP_EM = 0.2;

/**
 * A LONE LIST MARKER BELONGS TO THE TEXT BESIDE IT.
 *
 * One generator draws the bullet « • » at 12 pt, 2 pt LOWER than its item text at 10 pt (marker baseline 659.89, text
 * 661.89). That is more than `SAME_LINE_TOLERANCE`, so the marker would become a line of its own, sorted after the
 * text: each item published as a paragraph followed by a lone « • ».
 *
 * TWO POPULATIONS, the only ones measured so far (starting value to calibrate, thin: ONE document):
 *  - that marker: baseline 2 pt off on a 12 pt marker = 0.167 em, text starting 18 pt (1.5 em) to its right;
 *  - the next text line under a marker: a whole line pitch away, 1 em and more.
 * `MARKER_MAX_BASELINE_EM` sits between them. `MARKER_MAX_GAP_EM` (the text must START within 4 em to its right) is a
 * guard with no second population measured: it only keeps a marker from reaching across a column.
 *
 * Only a run that is ONLY a bullet character moves, onto the adjacent line whose leftmost item lies to the marker's
 * right and is not itself a marker. A line to its left, another marker, or text farther away: nothing moves.
 */
const MARKER_MAX_BASELINE_EM = 0.3;
const MARKER_MAX_GAP_EM = 4;

const isLoneMarker = (text: string | undefined): boolean =>
  text !== undefined && text.trim() !== "" && text.replace(BULLET, "") === "";

/** Is this known text blank? An unknown text is not. */
const isBlankText = (text: string | undefined): boolean => text !== undefined && text.trim() === "";

/** One item reseated from the line at index `from` to the line at index `to`. */
interface Move<T> {
  readonly from: number;
  readonly to: number;
  readonly item: T;
}

/** The lines once every moved item has left its line for the end of its new one, emptied lines dropped; the lines
 *  themselves when nothing moves. */
const applyMoves = <T>(groups: T[][], moves: readonly Move<T>[]): T[][] => {
  if (moves.length === 0) return groups;
  const moved = new Set(moves.map((move) => move.item));
  const reseated = groups.map((group) => group.filter((item) => !moved.has(item)));
  for (const move of moves) reseated[move.to]!.push(move.item);
  return reseated.filter((group) => group.length > 0);
};

/** The adjacent line (above first, then below) whose first item starts to the right of the marker, within reach, at
 *  nearly its baseline, and is neither a marker nor blank; `undefined` when there is none. */
const findMarkerHost = <T extends SuperscriptReading>(
  groups: readonly T[][],
  groupIndex: number,
  marker: T,
  size: number,
): number | undefined => {
  for (const hostIndex of [groupIndex - 1, groupIndex + 1]) {
    const host = groups[hostIndex];
    if (host === undefined || hostIndex === groupIndex) continue;
    const hostFirstItem = host.reduce((a, b) => (b.x < a.x ? b : a));
    if (isLoneMarker(hostFirstItem.text) || isBlankText(hostFirstItem.text)) continue;
    const gap = hostFirstItem.x - (marker.x + marker.width);
    if (!(hostFirstItem.x > marker.x && gap <= MARKER_MAX_GAP_EM * size)) continue;
    if (!(Math.abs(hostFirstItem.y - marker.y) <= MARKER_MAX_BASELINE_EM * size)) continue;
    return hostIndex;
  }
  return undefined;
};

/** Moves each lone list marker onto the adjacent line whose first item starts to its right at nearly its baseline. */
export const reseatListMarkers = <T extends SuperscriptReading>(groups: T[][], sizeOf: (item: T) => number): T[][] => {
  const moves: Move<T>[] = [];
  for (const [groupIndex, group] of groups.entries()) {
    for (const item of group) {
      if (!isLoneMarker(item.text)) continue;
      const hostIndex = findMarkerHost(groups, groupIndex, item, sizeOf(item));
      if (hostIndex !== undefined) moves.push({ from: groupIndex, to: hostIndex, item });
    }
  }
  return applyMoves(groups, moves);
};

/** The DOMINANT size of a line's items: the size carrying the most characters, a tie going to the LARGER size (between two halves,
 *  the one that carries the title). The ONE reading of a line's host size, shared by the page flow (`extractor/pdf-lines.ts`) and
 *  the table cells (`./cell-text.ts#raisedCallsOf`). */
export const findDominantSizeByCharacters = <T>(
  items: readonly T[],
  textOf: (item: T) => string,
  sizeOf: (item: T) => number,
): number => {
  const characterCountBySize = new Map<number, number>();
  for (const item of items)
    characterCountBySize.set(sizeOf(item), (characterCountBySize.get(sizeOf(item)) ?? 0) + textOf(item).length);
  return findMode(characterCountBySize, "largest") ?? 0;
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

/** The host size under a candidate is that of the text BENEATH it, not the tallest glyph of the line. A drop cap
 *  « C' » of 36 pt made its whole visual line (a visual line crosses the page, other columns included) a host of
 *  36 pt, and the two body lines above its baseline (9 pt, 19 and 10 pt higher) passed for its superscripts. The items
 *  of the host that overlap the candidate horizontally decide; a call that opens its line, before the first item,
 *  takes the nearest item's size. */
const findSizeUnder = <T extends SuperscriptReading>(
  item: T,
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

/** Moves each raised, smaller item onto the line below and each lowered, smaller item onto the line above it. Decided
 *  against the ORIGINAL grouping, applied afterwards: a reseated item never travels twice. `sizeOf` is the item's text size in points. */
export const reseatSuperscripts = <T extends SuperscriptReading>(
  groups: T[][],
  sizeOf: (item: T) => number,
  /** How far past the host's right edge (em x host size) an item may start and still follow it; 0 = inside the host's span. */
  trailingGapEm = 0,
): T[][] => {
  // The host is the line the item sits over, not the next one of the list: on a page of several columns the lines
  // interleave in y order, and the line after a note call is often another column's. The lines below (above for a
  // subscript) are walked and the first one within reach that contains the item wins.
  // Written limit: a wide line of another column, within reach and containing the call, would take it; "nearest
  // first" bounds that risk.
  const extents = groups.map((host) => ({ baseline: host[0]!.y, ...measureHostExtent(host) }));
  const isOverHost = (item: T, hostIndex: number, gap: number, hostSize: number): boolean => {
    const { left, right } = extents[hostIndex]!;
    // A number that opens its note ends just before the line's left edge (`LEADING_CALL_GAP_EM`); a call that
    // follows it starts inside, or just past its right edge for a cell (`trailingGapEm`).
    const itemRight = item.x + item.width;
    const isNoteNumber = itemRight <= left && left - itemRight <= LEADING_CALL_GAP_EM * hostSize;
    return isNoteNumber || (item.x > left && item.x < right + gap * hostSize);
  };
  // COST: the cheap height test comes first, and the walk stops once no further line can host the item: with the lines
  // top to bottom (checked, not assumed), the distance only grows, and no host is taller than the tallest item of the
  // page.
  let tallest = 0;
  for (const group of groups) for (const item of group) tallest = Math.max(tallest, sizeOf(item));
  const isTopToBottom = extents.every((extent, i) => i === 0 || extent.baseline <= extents[i - 1]!.baseline);
  const findHostBelow = (groupIndex: number, item: T): number | undefined => {
    for (let hostIndex = groupIndex + 1; hostIndex < groups.length; hostIndex++) {
      const { baseline } = extents[hostIndex]!;
      if (isTopToBottom && item.y - baseline > SUPERSCRIPT_MAX_RISE_EM * tallest) break;
      if (!(item.y > baseline)) continue;
      const hostSize = findSizeUnder(item, groups[hostIndex]!, sizeOf);
      if (!(item.y - baseline <= SUPERSCRIPT_MAX_RISE_EM * hostSize)) continue;
      if (!(sizeOf(item) <= SUPERSCRIPT_MAX_SIZE_RATIO * hostSize)) continue;
      if (isOverHost(item, hostIndex, trailingGapEm, hostSize)) return hostIndex;
    }
    return undefined;
  };
  const findHostAbove = (groupIndex: number, item: T): number | undefined => {
    for (let hostIndex = groupIndex - 1; hostIndex >= 0; hostIndex--) {
      const { baseline } = extents[hostIndex]!;
      if (isTopToBottom && baseline - item.y > SUBSCRIPT_MAX_DROP_EM * tallest) break;
      if (!(item.y < baseline)) continue;
      const hostSize = findSizeUnder(item, groups[hostIndex]!, sizeOf);
      if (!(baseline - item.y <= SUBSCRIPT_MAX_DROP_EM * hostSize)) continue;
      if (!(sizeOf(item) <= SUBSCRIPT_MAX_SIZE_RATIO * hostSize)) continue;
      if (isOverHost(item, hostIndex, trailingGapEm, hostSize)) return hostIndex;
    }
    return undefined;
  };

  const moves: Move<T>[] = [];
  const claimed = new Set<T>();
  for (const [groupIndex, group] of groups.entries()) {
    for (const item of group) {
      const to = findHostBelow(groupIndex, item);
      if (to === undefined) continue;
      moves.push({ from: groupIndex, to, item });
      claimed.add(item);
    }
  }
  for (const [groupIndex, group] of groups.entries()) {
    for (const item of group) {
      if (claimed.has(item) || isBlankText(item.text)) continue;
      const to = findHostAbove(groupIndex, item);
      if (to === undefined) continue;
      moves.push({ from: groupIndex, to, item });
    }
  }
  return applyMoves(groups, moves);
};
