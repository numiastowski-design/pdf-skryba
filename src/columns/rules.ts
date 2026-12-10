/** The rules the column files share: a run's box from its baseline, and two baselines that are one row. Moved from
 *  `columns/pdf-page-columns.ts` on 10/12/2026 when the columns became a module; the row zones keep their own copies
 *  (`extractor/pdf-row-rules.ts`), so the two may now be tuned apart.
 *  Not here: a rule only one column file uses (it stays beside its code).
 *  Imports nothing. */

/** A run's box, from its baseline: the share of the font size below and above it. Starting values, those of the
 *  drawings (04/12/2026): a Latin font's descender and cap height. */
export const DESCENT_EM = 0.22;
export const ASCENT_EM = 0.78;

/** Starting value to calibrate: two baselines this close are one row. */
export const SAME_ROW_PT = 1;
