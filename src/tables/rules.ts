/** The rules the table stages SHARE (detect, refine, coordinates, render): a position or a baseline tolerance. Each is
 *  the tables' own: its value was copied, unchanged, on 10/12/2026 from the file named beside it, and may drift apart
 *  from now on, on a measurement of tables alone. A rule read by one stage lives in that stage's `rules.ts`
 *  (`./detect/`, `./coordinates/`, `./render/`, split 11/12/2026), held by `./rules-stages.test.ts`.
 *  Not here: a rule only one table file uses and that was born in it (it stays beside its code), the coordinate table's
 *  own line tolerance (`./coordinates/coordinate-table.ts#COORDINATE_SAME_LINE_PT`), and the rectangle rules of the
 *  base (`doc-ir/internal#RECT_RULES`).
 *  Imports nothing, so any table file may read it during module initialisation. */

/** Two positions within this many PDF points are the same grid line / tab stop / frame edge. Taken from
 *  `layout/tolerances.ts#SAME_POSITION_PT`; now the tables' own. */
export const SAME_POSITION_PT = 2;

/** Two baselines (or edges) within this many PDF points are the same line / alignment. Taken from
 *  `layout/tolerances.ts#SAME_LINE_PT`; now the tables' own. */
export const SAME_LINE_PT = 1;
