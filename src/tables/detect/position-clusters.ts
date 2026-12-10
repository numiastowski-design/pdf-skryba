/** What counts as the SAME position on a page: the tolerance that merges near-duplicate coordinates into one line, and
 *  the minimum number of boundaries below which there is no grid at all.
 *  Not here: what is done with the clusters, such as grids from painted lines (`./vector-grid.ts`), from aligned
 *  columns (`./aligned-grid.ts`), and cells from intersections (`./intersection-cells.ts`).
 *  Called by: `./vector-grid.ts`, `./aligned-grid.ts`, `./intersection-cells.ts`, `../render/cell-text.ts`. */
import { SAME_POSITION_PT } from "../rules";

/** Two line positions within this many PDF points are the same grid line: stroked lines and rectangle edges are never
 *  exact duplicates, even when the generator meant one straight border. */
export const CLUSTER_TOLERANCE = SAME_POSITION_PT;

/** A grid needs at least this many boundary lines per axis, so at least one real row or column: two collinear points
 *  do not make a table. */
export const MIN_BOUNDARIES = 2;

export interface PositionGroup<T> {
  center: number;
  members: T[];
}

/** Groups items by CHAINING: sorted by position, an item joins the group while it is within `tolerance` of the group's
 *  LAST member (so a border painted at 100, 102, 104, 106 is one group of centre 103). The group's members are exactly the
 *  items chained, never a window around the centre. Sorted ascending by position (stable for equal positions).
 *  Other groupers differ on purpose: `extractor/pdf-bands.ts#columnEdge` and
 *  `paragraphs/pdf-line-breaks.ts#valueColumnStarts` anchor on the first key seen, `columns/gutter.ts` chains with its own
 *  tolerance. */
export function clusterGroups<T>(
  items: readonly T[],
  positionOf: (item: T) => number,
  tolerance = CLUSTER_TOLERANCE,
): PositionGroup<T>[] {
  if (items.length === 0) return [];
  const sorted = items.map((item) => ({ item, position: positionOf(item) })).sort((a, b) => a.position - b.position);
  const groups: { positions: number[]; members: T[] }[] = [
    { positions: [sorted[0]!.position], members: [sorted[0]!.item] },
  ];
  for (let i = 1; i < sorted.length; i++) {
    const { item, position } = sorted[i]!;
    const current = groups[groups.length - 1]!;
    if (position - current.positions[current.positions.length - 1]! <= tolerance) {
      current.positions.push(position);
      current.members.push(item);
    } else groups.push({ positions: [position], members: [item] });
  }
  return groups.map((group) => ({
    center: group.positions.reduce((a, b) => a + b, 0) / group.positions.length,
    members: group.members,
  }));
}

/** Merges near-duplicate positions (the same intended border, stroked as several path segments with slightly different
 *  endpoints) into cluster centres. Input order does not matter; the output is sorted ascending, and callers that need
 *  descending (rows) reverse it themselves. */
export function clusterPositions(values: readonly number[], tolerance = CLUSTER_TOLERANCE): number[] {
  return clusterGroups(values, (value) => value, tolerance).map((group) => group.center);
}
