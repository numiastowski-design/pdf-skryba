/** The grid detection's own rules (split from `../rules.ts` on 11/12/2026): read by `./` alone
 *  (`../rules-stages.test.ts`). Imports nothing. */

/** A stroke must span at least this fraction of a grid band or extent to count as part of it. Taken from
 *  `layout/tolerances.ts#MIN_COVERAGE`; now the tables' own. */
export const MIN_COVERAGE = 0.6;
