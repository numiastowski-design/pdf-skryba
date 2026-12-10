/** The dominant size of a line's items, by characters: a measure with no threshold, shared by the page flow
 *  (`extractor/pdf-lines.ts`) and the table cells (`tables/render/cell-text.ts`).
 *  Not here: what the size then decides (each caller). */

import { findMode } from "./mode";

/** The DOMINANT size of a line's items: the size carrying the most characters, a tie going to the LARGER size (between two halves,
 *  the one that carries the title). The ONE reading of a line's host size, shared by the page flow (`extractor/pdf-lines.ts`) and
 *  the table cells (`tables/render/cell-text.ts#raisedCallsOf`). */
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
