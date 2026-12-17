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

/** A stroke at most this thick is a painted RULE; the edges of a fill carry the fill's smaller side
 *  (`detect/pdf-table-detector.ts#pathThickness`). Starting value to calibrate: rules of 0.5 pt, shading strips of
 *  8.6 pt and more (one text line high), report 19 (09/12/2026); text highlights of 13.4 pt, 282-dsfa p5 (17/12/2026).
 *  Moved here from `refine/shading-edges.ts` on 17/12/2026: detect reads it too. */
export const RULE_MAX_THICKNESS_PT = 3;

/** Two baselines (or edges) within this many PDF points are the same line / alignment. Taken from
 *  `layout/tolerances.ts#SAME_LINE_PT`; now the tables' own. */
export const SAME_LINE_PT = 1;

/** Font sizes are compared rounded to this many points (one body comes out at 6.499 and 6.501). Copied on 11/12/2026
 *  from `layout/mode.ts`, where it was shared by six families; now this family's own. */
export const SIZE_STEP_PT = 0.25;
