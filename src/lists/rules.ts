/** The rules the list files share. Copied, value unchanged, from `layout/tolerances.ts#SAME_LINE_PT` on 10/12/2026 when
 *  the lists became a module: now theirs, to be tuned on lists alone.
 *  Not here: a rule only one list file uses (it stays beside its code, as `MIN_ITEMS` or `MARKER_MAX_GAP_EM`).
 *  Imports nothing. */

/** Two baselines or left edges within this many PDF points are the same line / the same alignment. */
export const SAME_LINE_PT = 1;

/** How far an item's text or its wrapped lines may stand from its list's, in em of the item's size: family « loose
 *  hanging indent » (17/12/2026, `./bullet-runs.ts`, its measures there), shared by the typed runs (`./typed-marker-run.ts`,
 *  47-GrandSoissons p14: wraps at 64.1 and 65.2 pt, 0.11 em at 10 pt). Starting value to calibrate. */
export const LOOSE_INDENT_MAX_EM = 0.5;
