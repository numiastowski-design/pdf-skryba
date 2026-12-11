/** The rules the row zones and their forms read (`./pdf-row-zones.ts`, `./pdf-row-forms.ts`): a run's box from its
 *  baseline, and two baselines that are one row. Copied, values unchanged, from the column module on 10/12/2026
 *  (`columns/rules.ts`); now the row zones' own, to be tuned on row zones alone.
 *  Imports nothing. */

/** A run's box, from its baseline: the share of the font size below and above it. */
export const DESCENT_EM = 0.22;
export const ASCENT_EM = 0.78;

/** Starting value to calibrate: two baselines this close are one row. */
export const SAME_ROW_PT = 1;

/** A line opening on a bullet. Copied, characters unchanged, from `lists/list.ts#BULLET` on 10/12/2026; now the row
 *  zones' own. */
export const BULLET = /^\s*[•▪◦‣·●⁃→]\s*/u;
