/** A LINE OF TEXT THAT STOPS A COLUMN LINE: a running header, a title or a caption straddling a gutter, closer to the
 *  columns than a corridor's height, does not remove their line (rule 4 of `./page-columns.ts`): the line stops at it. A
 *  catalogue page, two columns of lots under a header 7.6 pt above them (under 1 em, so no corridor): the header lay in
 *  the columns' slice, the gutter had no line, and the page was read in rows across both columns (08/12/2026).
 *  Decides: which full-width white, thinner than a corridor, cuts the slices of the search as a corridor does. Such a
 *  white stands between a line of text that crosses a candidate line and the content that line runs through, and:
 *  (a) what touches the white at the candidate, across it, is text or a written space, never a rule nor a picture;
 *      written limit: a header underlined by a rule, or drawn on a filled band, is not rescued;
 *  (b) the white is at least the corridors' ratio times the page's median line white (the caller's `minWhite`); with no
 *      median measured there is no stop. Only the 1 em floor of a corridor falls, and only here;
 *  (c) beyond the text, up to the next corridor, there are not two columns already (rule 6 on both sides, the elements
 *      crossing the candidate left out): a line of text in the MIDDLE of two columns still removes their line;
 *  (d) the candidate is free from the white to the next corridor (or to another such white), with something on both
 *      sides of it there: a gap between two words of the first line under a paragraph's white is no candidate. Rules 6
 *      and 7 then judge the line on that height, in the caller's search over the cut slices.
 *  NOT here: the corridors the page gives out and the big whites read (rule 2, unchanged), the sweep and the rules of
 *  the search (`./page-columns.ts`).
 *  Called by: `./page-columns.ts`, around its search.
 *  PURE: no I/O, no clock, no randomness. */

import { hasContent, type Obstacle } from "./column-sides";
import { spend, type Budget } from "./column-work";
import type { Corridor } from "./page-columns";

/** How close two edges are to be the same edge. */
const EDGE_PT = 0.5;

/** What the search shows of each free stretch it sweeps: the stretch, the boxes crossing the interval (a, b). */
export type SeeStretch = (stretch: Corridor, crossing: readonly Obstacle[], a: number, b: number) => void;

export interface StopScene {
  /** Every full-width white between two visible elements, top first, corridors included. */
  whites: readonly Corridor[];
  corridors: readonly Corridor[];
  visible: readonly Obstacle[];
  /** The written spaces among the obstacles of the search: part of a line of text, though not visible. */
  spaces: ReadonlySet<Obstacle>;
  emPt: number;
  /** The least height of a white that stops a line; 0 when the page has no median line white. */
  minWhite: number;
}

interface Band {
  top: number;
  bottom: number;
}

const within = (box: Obstacle, band: Band): boolean => box.yMax > band.bottom && box.yMin < band.top;

/** The search run on the corridors; then, when a line of text stops a candidate, run again on the corridors and the
 *  whites at those texts. A page with no white between `minWhite` and 1 em is searched once, as before. */
export function searchedWithStops<T>(
  search: (corridors: readonly Corridor[], see?: SeeStretch) => T,
  scene: StopScene,
  budget: Budget,
): T {
  const { corridors, visible, spaces } = scene;
  const thin = scene.whites
    .filter((white) => {
      const height = white.top - white.bottom;
      return scene.minWhite > 0 && height >= scene.minWhite && height < scene.emPt;
    })
    .sort((p, q) => q.top - p.top);
  if (thin.length === 0) return search(corridors);

  /** The thin white whose `end` stands at `edge`; the whites do not overlap, so both ends sort alike. */
  const whiteAt = (edge: number, end: "top" | "bottom"): Corridor | undefined => {
    let low = 0;
    let high = thin.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      const white = thin[middle]!;
      if (Math.abs(white[end] - edge) <= EDGE_PT) return white;
      if (white[end] > edge) low = middle + 1;
      else high = middle - 1;
    }
    return undefined;
  };

  /** Whether the text on the `textSide` of `white` stops the candidate (a, b), free over `stretch`. */
  const stops = (
    white: Corridor,
    textSide: "above" | "below",
    stretch: Corridor,
    crossing: readonly Obstacle[],
    a: number,
    b: number,
  ): boolean => {
    spend(budget, corridors.length + crossing.length);
    // The slice the white lies in, between the corridors around it.
    let sliceTop = Infinity;
    let sliceBottom = -Infinity;
    for (const corridor of corridors) {
      if (corridor.bottom >= white.top) sliceTop = Math.min(sliceTop, corridor.bottom);
      if (corridor.top <= white.bottom) sliceBottom = Math.max(sliceBottom, corridor.top);
    }
    const isAbove = textSide === "above";
    // (d) The candidate runs free to the slice's other end, or to another thin white.
    const isFree = isAbove
      ? stretch.bottom <= sliceBottom + EDGE_PT || whiteAt(stretch.bottom, "bottom") !== undefined
      : stretch.top >= sliceTop - EDGE_PT || whiteAt(stretch.top, "top") !== undefined;
    if (!isFree) return false;
    // (a) What ends the stretch at the white is text, with its spaces.
    const touching = crossing.filter((box) =>
      isAbove ? Math.abs(box.yMin - white.top) <= EDGE_PT : Math.abs(box.yMax - white.bottom) <= EDGE_PT,
    );
    if (touching.length === 0 || !touching.every((box) => box.kind === "text" || spaces.has(box))) return false;
    const run: Band = isAbove ? { top: white.bottom, bottom: sliceBottom } : { top: sliceTop, bottom: white.top };
    const beyond: Band = isAbove ? { top: sliceTop, bottom: white.top } : { top: white.bottom, bottom: sliceBottom };
    spend(budget, visible.length);
    let hasLeft = false;
    let hasRight = false;
    const far: Obstacle[] = [];
    for (const box of visible) {
      if (within(box, run)) {
        hasLeft ||= box.xMax <= a;
        hasRight ||= box.xMin >= b;
      } else if (within(box, beyond) && !(box.xMin <= a && box.xMax >= b)) far.push(box);
    }
    if (!hasLeft || !hasRight) return false;
    // (c) Two columns beyond the text: it stands in their middle.
    const x = (a + b) / 2;
    return !(hasContent(far, -Infinity, x) && hasContent(far, x, Infinity));
  };

  const stopping = new Set<Corridor>();
  const see: SeeStretch = (stretch, crossing, a, b) => {
    spend(budget, 1);
    const under = whiteAt(stretch.top, "top");
    if (under !== undefined && !stopping.has(under) && stops(under, "above", stretch, crossing, a, b))
      stopping.add(under);
    const over = whiteAt(stretch.bottom, "bottom");
    if (over !== undefined && !stopping.has(over) && stops(over, "below", stretch, crossing, a, b)) stopping.add(over);
  };
  const found = search(corridors, see);
  if (stopping.size === 0) return found;
  return search([...corridors, ...stopping].sort((p, q) => q.top - p.top));
}
