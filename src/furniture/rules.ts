/** The rules the page-furniture files share. Copied, value unchanged, from `layout/tolerances.ts#SAME_LINE_PT` on
 *  10/12/2026 when page furniture (running headers, footers, page numbers) became a module: now its own, to be tuned on
 *  furniture alone.
 *  Not here: the furniture thresholds read by one file (they stay beside their code, `./page-furniture.ts`).
 *  Imports nothing. */

/** Two positions within this many PDF points are the same place on the page. */
export const SAME_LINE_PT = 1;
