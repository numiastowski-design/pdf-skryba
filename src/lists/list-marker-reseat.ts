/** A lone list marker drawn off its text's baseline is moved onto the text beside it: a LIST rule (it reads the bullet
 *  characters of `./list.ts`), applied while the page's lines are grouped (`layout/baseline-lines.ts`). It lived beside the
 *  superscripts until 10/12/2026.
 *  Not here: the superscripts and subscripts (`superscript/`), the list items themselves (`./list.ts`). */

import { BULLET } from "./list";
import { applyMoves, isBlankText, type Move } from "../layout/line-moves";

/** What the rule reads of a run: its box and, when known, its text. */
export interface MarkerReading {
  x: number;
  y: number;
  width: number;
  text?: string;
}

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

/** The adjacent line (above first, then below) whose first item starts to the right of the marker, within reach, at
 *  nearly its baseline, and is neither a marker nor blank; `undefined` when there is none. */
const findMarkerHost = <T extends MarkerReading>(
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
export const reseatListMarkers = <T extends MarkerReading>(groups: T[][], sizeOf: (item: T) => number): T[][] => {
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
