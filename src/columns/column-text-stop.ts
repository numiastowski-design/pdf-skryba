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
 *  Bound: the corridors and the stopping whites together number at most the scene's `maxCorridors`; past it the
 *  search throws `OutOfWork`.
 *  PURE: no I/O, no clock, no randomness. */

import { SAME_BASELINE_PT, type Obstacle } from "./column-sides";
import { OutOfWork, spend, type Budget } from "./column-work";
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
  /** The most corridors a search is cut by, the stopping whites counted with them. */
  maxCorridors: number;
}

interface Band {
  top: number;
  bottom: number;
}

const within = (box: Obstacle, band: Band): boolean => box.yMax > band.bottom && box.yMin < band.top;

/** One side of a thin white: where the candidate's run ends, what the run holds, and what stands beyond the text. */
interface Side {
  /** The end of the white's slice on the run's side: the next corridor. */
  runEnd: number;
  /** Among the boxes of the run: the least right edge and the greatest left edge. */
  leftmostEnd: number;
  rightmostStart: number;
  /** Beyond the text, up to the next corridor: the pictures, and the texts sorted by baseline. */
  pictures: Obstacle[];
  texts: (Obstacle & { baseline: number })[];
}

function sideRead(white: Corridor, isAbove: boolean, { corridors, visible }: StopScene, budget: Budget): Side {
  spend(budget, corridors.length + visible.length);
  // The slice the white lies in, between the corridors around it.
  let sliceTop = Infinity;
  let sliceBottom = -Infinity;
  for (const corridor of corridors) {
    if (corridor.bottom >= white.top) sliceTop = Math.min(sliceTop, corridor.bottom);
    if (corridor.top <= white.bottom) sliceBottom = Math.max(sliceBottom, corridor.top);
  }
  const run: Band = isAbove ? { top: white.bottom, bottom: sliceBottom } : { top: sliceTop, bottom: white.top };
  const beyond: Band = isAbove ? { top: sliceTop, bottom: white.top } : { top: white.bottom, bottom: sliceBottom };
  const side: Side = {
    runEnd: isAbove ? sliceBottom : sliceTop,
    leftmostEnd: Infinity,
    rightmostStart: -Infinity,
    pictures: [],
    texts: [],
  };
  for (const box of visible) {
    if (within(box, run)) {
      side.leftmostEnd = Math.min(side.leftmostEnd, box.xMax);
      side.rightmostStart = Math.max(side.rightmostStart, box.xMin);
    } else if (!within(box, beyond)) continue;
    else if (box.kind === "image") side.pictures.push(box);
    else if (box.kind === "text" && box.baseline !== undefined) side.texts.push({ ...box, baseline: box.baseline });
  }
  side.texts.sort((p, q) => p.baseline - q.baseline);
  return side;
}

/** Rule 6 beyond the text, between `from` and `to`, the elements crossing the candidate (a, b) left out: a picture, or
 *  two lines of text. It stops at the second line, and charges what it looked at. */
function holdsColumn(side: Side, a: number, b: number, from: number, to: number, budget: Budget): boolean {
  const counts = (box: Obstacle): boolean => {
    const centre = (box.xMin + box.xMax) / 2;
    return centre > from && centre < to && !(box.xMin <= a && box.xMax >= b);
  };
  let looked = 0;
  let lines = 0;
  let last = -Infinity;
  let holds = side.pictures.some((box) => {
    looked += 1;
    return counts(box);
  });
  for (let index = 0; !holds && index < side.texts.length; index += 1) {
    const box = side.texts[index]!;
    looked += 1;
    if (!counts(box)) continue;
    if (box.baseline - last > SAME_BASELINE_PT) lines += 1;
    last = box.baseline;
    holds = lines >= 2;
  }
  spend(budget, looked);
  return holds;
}

/** The search run on the corridors; then, when a line of text stops a candidate, run again on the corridors and the
 *  whites at those texts. A page with no white between `minWhite` and 1 em is searched once, as before. */
export function searchedWithStops<T>(
  search: (corridors: readonly Corridor[], see?: SeeStretch) => T,
  scene: StopScene,
  budget: Budget,
): T {
  const { corridors, spaces } = scene;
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

  /** What stands on each side of a thin white, read once for the white: no candidate changes it. Tried then dropped:
   *  reading it at every candidate, each time over every box of the page; two columns of 300 lines with a paragraph
   *  white every ten lines went past the work bound and lost their gutter (performance review, 08/12/2026). */
  const sides = new Map<Corridor, Partial<Record<"above" | "below", Side>>>();
  const sideOf = (white: Corridor, textSide: "above" | "below"): Side => {
    const known = sides.get(white) ?? {};
    sides.set(white, known);
    return (known[textSide] ??= sideRead(white, textSide === "above", scene, budget));
  };

  /** The boxes of `crossing` whose `edge` stands at `at`. The boxes crossing one interval are sorted once for all its
   *  stretches: filtered at every stretch, they were the second half of the same cost. */
  const sorted = { of: undefined as readonly Obstacle[] | undefined, yMin: [] as Obstacle[], yMax: [] as Obstacle[] };
  const endingAt = (crossing: readonly Obstacle[], edge: "yMin" | "yMax", at: number): Obstacle[] => {
    if (sorted.of !== crossing) {
      spend(budget, 2 * crossing.length);
      sorted.of = crossing;
      sorted.yMin = [...crossing].sort((p, q) => p.yMin - q.yMin);
      sorted.yMax = [...crossing].sort((p, q) => p.yMax - q.yMax);
    }
    const boxes = sorted[edge];
    let low = 0;
    let high = boxes.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (boxes[middle]![edge] < at - 2 * EDGE_PT) low = middle + 1;
      else high = middle;
    }
    let end = low;
    while (end < boxes.length && boxes[end]![edge] <= at + 2 * EDGE_PT) end += 1;
    spend(budget, end - low);
    return boxes.slice(low, end).filter((box) => Math.abs(box[edge] - at) <= EDGE_PT);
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
    spend(budget, 1);
    const side = sideOf(white, textSide);
    const isAbove = textSide === "above";
    // (d) The candidate runs free to the slice's other end, or to another thin white: another by identity. The whites
    // do not overlap, so a stretch that ends on the white it started from never left it (a gap between two words, one
    // over and one under a paragraph white). Tried then dropped: any thin white at the stretch's end, this one too.
    const reaches = (edge: number, end: "top" | "bottom"): boolean => (whiteAt(edge, end) ?? white) !== white;
    const isFree = isAbove
      ? stretch.bottom <= side.runEnd + EDGE_PT || reaches(stretch.bottom, "bottom")
      : stretch.top >= side.runEnd - EDGE_PT || reaches(stretch.top, "top");
    if (!isFree) return false;
    // (a) What ends the stretch at the white is text, with its spaces.
    const touching = isAbove ? endingAt(crossing, "yMin", white.top) : endingAt(crossing, "yMax", white.bottom);
    if (touching.length === 0 || !touching.every((box) => box.kind === "text" || spaces.has(box))) return false;
    if (side.leftmostEnd > a || side.rightmostStart < b) return false;
    // (c) Two columns beyond the text: it stands in their middle.
    const x = (a + b) / 2;
    return !(holdsColumn(side, a, b, -Infinity, x, budget) && holdsColumn(side, a, b, x, Infinity, budget));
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
  // Past the bound the page has no column, as past its work bound: the second search costs by the corridors it is cut by.
  if (corridors.length + stopping.size > scene.maxCorridors) throw new OutOfWork();
  return search([...corridors, ...stopping].sort((p, q) => q.top - p.top));
}
