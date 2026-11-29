/** Splits a list into consecutive groups of at most `size` items, in order. Each caller decides what a group is and
 *  how large it may be; this module imports nothing. */
export function splitIntoChunks<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let start = 0; start < items.length; start += size) groups.push(items.slice(start, start + size));
  return groups;
}

/** @deprecated Since 0.11.0: use {@link splitIntoChunks}, the same function. Removed in 1.0. */
export const chunk = splitIntoChunks;
