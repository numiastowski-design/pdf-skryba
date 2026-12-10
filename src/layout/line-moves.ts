/** Moving runs between the lines of a page: one move, and the lines once the moves are applied. A mechanism with no
 *  threshold, shared by the superscript reading (`superscript/reseat.ts`) and the lone list marker
 *  (`lists/list-marker-reseat.ts`).
 *  Not here: which run moves where (each caller's rule). */

/** One item reseated from the line at index `from` to the line at index `to`. */
export interface Move<T> {
  readonly from: number;
  readonly to: number;
  readonly item: T;
}

/** The lines once every moved item has left its line for the end of its new one, emptied lines dropped; the lines
 *  themselves when nothing moves. */
export const applyMoves = <T>(groups: T[][], moves: readonly Move<T>[]): T[][] => {
  if (moves.length === 0) return groups;
  const moved = new Set(moves.map((move) => move.item));
  const reseated = groups.map((group) => group.filter((item) => !moved.has(item)));
  for (const move of moves) reseated[move.to]!.push(move.item);
  return reseated.filter((group) => group.length > 0);
};

/** Is this known text blank? An unknown text is not. */
export const isBlankText = (text: string | undefined): boolean => text !== undefined && text.trim() === "";
