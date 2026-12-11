/** The rules the column files share: a run's box from its baseline, and two baselines that are one row. Moved from
 *  `columns/pdf-page-columns.ts` on 10/12/2026 when the columns became a module; the row zones keep their own copies
 *  (`rows/pdf-row-rules.ts`), so the two may now be tuned apart.
 *  Not here: a rule only one column file uses (it stays beside its code).
 *  Imports nothing. */

/** A run's box, from its baseline: the share of the font size below and above it. Starting values, those of the
 *  drawings (04/12/2026): a Latin font's descender and cap height. */
export const DESCENT_EM = 0.22;
export const ASCENT_EM = 0.78;

/** Starting value to calibrate: two baselines this close are one row. */
export const SAME_ROW_PT = 1;

/** Font sizes are compared rounded to this many points (one body comes out at 6.499 and 6.501). Copied on 11/12/2026
 *  from `layout/mode.ts`, where it was shared by six families; now this family's own. */
export const SIZE_STEP_PT = 0.25;
