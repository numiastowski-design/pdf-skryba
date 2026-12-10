/** Windows in a list sorted by a key, ascending: the bounded neighbour searches that keep a pass over a hostile page from
 *  comparing every pair (review of 10/12/2026). */

/** The first index whose key is at least `value`, or the list's length. */
export function firstIndexAtLeast<T>(sorted: readonly T[], value: number, key: (item: T) => number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (key(sorted[middle]!) < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The items whose key lies in [from, to], in their order. */
export function itemsBetween<T>(sorted: readonly T[], from: number, to: number, key: (item: T) => number): T[] {
  const items: T[] = [];
  for (let index = firstIndexAtLeast(sorted, from, key); index < sorted.length; index++) {
    const item = sorted[index]!;
    if (key(item) > to) break;
    items.push(item);
  }
  return items;
}
