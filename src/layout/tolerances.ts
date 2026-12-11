/** The shared numeric tolerances of the layout code: one source for values that several modules need to agree on.
 *  Not here: the comparison (strict or not) and the reason of each use; the tables' own tolerances, the same-position
 *  and coverage rules included (`tables/rules.ts`, `tables/detect/rules.ts`). */

/** Two baselines (or edges) within this many PDF points are the same line / alignment. */
export const SAME_LINE_PT = 1;
