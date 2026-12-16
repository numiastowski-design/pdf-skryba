/** THE COLUMN ZONES OF A PAGE AS A TREE, from its column lines (`columns/page-columns.ts`), for the band reading
 *  (`reading/pdf-bands.ts#readingZones`). Two things the slices across the page could not say (owner's drawing of the newspaper
 *  `sd-2479793` p1, 06/12/2026):
 *  1. A line that HOLDS others (theirs heights inside its own) cuts the page first; the others are zones of its cells. The
 *     sidebar beside an article is read whole, then the article; slices across the page cut the sidebar into pieces.
 *  2. A gutter that STEPS is one cut: a line that ends where another starts, a little to its side, just below. Under the
 *     photo the article's gutters move 44 and 41 pt over; read as two lines, the page was cut between them.
 *  3. A zone that is a column family's framed box and the text beside it, whole, carries the box's side
 *     (`DeclaredZone.framedBox`, 16/12/2026); a line that steps or a zone cut in slices does not.
 *  Decides: the steps, the holding lines, the zones. NOT here: the lines (`columns/page-columns.ts`), the reading.
 *  PURE: no I/O, no clock, no randomness. */

import type { CutStep, DeclaredZone } from "../model";
import type { ColumnLine } from "./page-columns";

/** Starting values to calibrate, seen on the newspaper p1:
 *   `MAX_STEP_PT`  60  a step moves the gutter this far at most (the newspaper's: 44 and 41)
 *   `EDGE_PT`       2  two heights this close are the same height */
const MAX_STEP_PT = 60;
const EDGE_PT = 2;
/** Hardening, no layout measured: past this many nested levels, the cuts inside a cell are not read as zones (review of
 *  06/12/2026: a staircase of nested lines recursed once per level). The newspaper p1 nests 2. */
const MAX_DEPTH = 8;

/** A cut: its pieces top to bottom (one when it does not step). */
interface Chain {
  steps: CutStep[];
  top: number;
  bottom: number;
  /** The x a flat reader uses: that of its tallest piece. */
  x: number;
  /** The side of a column family's framed box, when the cut is that family's line alone (`ColumnLine.framedBox`). */
  framedBox?: "left" | "right";
}

const height = (line: { top: number; bottom: number }): number => line.top - line.bottom;

/** Whether `lower` goes on where `upper` stops: it starts within the last half of the shorter one's height of `upper`'s
 *  end (overlapping or just below), ends lower, and stands at most `MAX_STEP_PT` to its side. */
const stepsFrom = (upper: CutStep, lower: CutStep): boolean =>
  lower.top < upper.top - EDGE_PT &&
  lower.bottom < upper.bottom - EDGE_PT &&
  lower.top >= upper.bottom - EDGE_PT &&
  lower.top - upper.bottom <= Math.min(height(upper), height(lower)) / 2 &&
  Math.abs(lower.x - upper.x) <= MAX_STEP_PT;

/** The lines chained into cuts, top first: each line goes on into the nearest line (in x) that steps from it. */
function chainsOf(columns: readonly ColumnLine[]): Chain[] {
  const lines = [...columns].sort((a, b) => b.top - a.top || a.x - b.x);
  const taken = new Set<ColumnLine>();
  const chains: Chain[] = [];
  for (const start of lines) {
    if (taken.has(start)) continue;
    taken.add(start);
    const steps: CutStep[] = [{ x: start.x, top: start.top, bottom: start.bottom }];
    for (;;) {
      const last = steps[steps.length - 1]!;
      const next = lines
        .filter((line) => !taken.has(line) && stepsFrom(last, line))
        .sort((a, b) => Math.abs(a.x - last.x) - Math.abs(b.x - last.x))[0];
      if (next === undefined) break;
      taken.add(next);
      steps.push({ x: next.x, top: next.top, bottom: next.bottom });
    }
    const tallest = steps.reduce((best, step) => (height(step) > height(best) ? step : best));
    const box = steps.length === 1 ? start.framedBox : undefined;
    chains.push({
      steps,
      top: steps[0]!.top,
      bottom: steps[steps.length - 1]!.bottom,
      x: tallest.x,
      ...(box === undefined ? {} : { framedBox: box }),
    });
  }
  return chains;
}

/** The slices of some cuts: cut, top to bottom, where the set of cuts changes; each slice holds the cuts that cover it,
 *  neighbouring slices with the same cuts are one zone. A short cut beside a long one thus makes its own zone and never
 *  cuts the long one's whole height (invoice 15: the line between the price columns split the client block above
 *  them). Tried then dropped: the tallest line making a zone that every overlapping line joined. */
function slicesOf(chains: readonly Chain[]): { top: number; bottom: number; chains: Chain[] }[] {
  // Edges closer than `EDGE_PT` are one: two gutters of one row of columns end a fraction of a point apart, and the
  // sliver between them is no zone.
  const edges: number[] = [];
  for (const edge of chains.flatMap((chain) => [chain.top, chain.bottom]).sort((a, b) => b - a))
    if (edges.length === 0 || edges[edges.length - 1]! - edge > EDGE_PT) edges.push(edge);
  const zones: { top: number; bottom: number; chains: Chain[] }[] = [];
  for (let index = 0; index + 1 < edges.length; index += 1) {
    const top = edges[index]!;
    const bottom = edges[index + 1]!;
    const across = chains
      .filter((chain) => chain.top >= top - EDGE_PT && chain.bottom <= bottom + EDGE_PT)
      .sort((a, b) => a.x - b.x);
    if (across.length === 0) continue;
    const last = zones[zones.length - 1];
    if (last !== undefined && last.bottom === top && sameChains(last.chains, across))
      zones[zones.length - 1] = { ...last, bottom };
    else zones.push({ top, bottom, chains: across });
  }
  return zones;
}

const sameChains = (a: readonly Chain[], b: readonly Chain[]): boolean =>
  a.length === b.length && a.every((chain, index) => chain === b[index]);

/** Whether the two sides of a line share their rows over its height (`columns/pdf-page-columns.ts#rowsMeet`). */
export type RowsMeet = (x: number, top: number, bottom: number) => boolean;

/** Whether `outer` holds `inner`: `inner`'s height inside `outer`'s, `outer` taller, and its two sides NOT on shared
 *  rows: a form's labels and values (invoice 15) are read row by row across the line, a sidebar beside an article is
 *  not. */
const holds = (outer: Chain, inner: Chain, rowsMeet: ChainRows): boolean =>
  outer !== inner &&
  inner.top <= outer.top + EDGE_PT &&
  inner.bottom >= outer.bottom - EDGE_PT &&
  height(outer) > height(inner) + EDGE_PT &&
  !rowsMeet(outer);

/** `RowsMeet` on a cut, measured once per cut: the geometry is tested first, and each measure scans the page's runs
 *  (review of 06/12/2026: every pair of cuts measured them again, at every level of the tree). */
type ChainRows = (chain: Chain) => boolean;

const onceEach = (rowsMeet: RowsMeet | undefined): ChainRows => {
  const known = new Map<Chain, boolean>();
  return (chain) => {
    if (rowsMeet === undefined) return false;
    let meets = known.get(chain);
    if (meets === undefined) {
      meets = rowsMeet(chain.x, chain.top, chain.bottom);
      known.set(chain, meets);
    }
    return meets;
  };
};

/** Where a cut stands at height `y`: the piece above its step, or below it; a step is taken in the middle of the two
 *  pieces' overlap (or of the white between them). */
export function cutAt(steps: readonly CutStep[], y: number): number {
  for (let index = 0; index + 1 < steps.length; index += 1) {
    const step = (steps[index]!.bottom + steps[index + 1]!.top) / 2;
    if (y >= step) return steps[index]!.x;
  }
  return steps[steps.length - 1]!.x;
}

/** The side of a column family's framed box when a zone is that box and the text beside it, whole: its one cut is the
 *  family's line, over the line's whole height, and nothing nests inside. Any other zone: none. */
function boxOf(
  slice: { top: number; bottom: number; chains: readonly Chain[] },
  inner: readonly (readonly DeclaredZone[] | undefined)[],
): "left" | "right" | undefined {
  const only = slice.chains.length === 1 ? slice.chains[0]! : undefined;
  const isWhole =
    only !== undefined &&
    Math.abs(only.top - slice.top) <= EDGE_PT &&
    Math.abs(only.bottom - slice.bottom) <= EDGE_PT &&
    inner.every((cell) => cell === undefined);
  return isWhole ? only.framedBox : undefined;
}

/** The zones of some cuts: the cuts that hold every other one cut first, the others become the zones of their cells. */
function zonesOf(chains: readonly Chain[], rowsMeet: ChainRows, depth = 1): DeclaredZone[] {
  const outer = chains.filter((chain) => chains.every((other) => other === chain || !holds(other, chain, rowsMeet)));
  const inside = chains.filter((chain) => !outer.includes(chain));
  return slicesOf(outer).map((slice) => {
    const zone: DeclaredZone = { top: slice.top, bottom: slice.bottom, cuts: slice.chains.map((chain) => chain.x) };
    const steps = slice.chains.map((chain) => (chain.steps.length > 1 ? chain.steps : undefined));
    const edges = [-Infinity, ...zone.cuts, Infinity];
    const inner = edges.slice(1).map((right, band) => {
      const left = edges[band]!;
      const mine = inside.filter(
        (chain) =>
          chain.x > left &&
          chain.x < right &&
          chain.top <= slice.top + EDGE_PT &&
          chain.bottom >= slice.bottom - EDGE_PT,
      );
      return mine.length === 0 || depth >= MAX_DEPTH ? undefined : zonesOf(mine, rowsMeet, depth + 1);
    });
    const box = boxOf(slice, inner);
    return {
      ...zone,
      ...(steps.some((step) => step !== undefined) ? { steps } : {}),
      ...(inner.some((cell) => cell !== undefined) ? { inner } : {}),
      ...(box === undefined ? {} : { framedBox: box }),
    };
  });
}

/** The column zones of a page, from its column lines. */
export function zoneTree(columns: readonly ColumnLine[], rowsMeet?: RowsMeet): DeclaredZone[] {
  return zonesOf(chainsOf(columns), onceEach(rowsMeet));
}
