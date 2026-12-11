/** The rules the heading files share. Copied, value unchanged, from `layout/tolerances.ts#SAME_LINE_PT` on 10/12/2026
 *  when the headings became a module: now theirs, to be tuned on headings alone.
 *  Not here: a rule only one heading file uses (it stays beside its code, as `DEFAULT_HEADING_SIZE_RATIO` or
 *  `MIN_PAGE_BODY_LETTERS`).
 *  Imports nothing. */

/** Two left edges within this many PDF points are the same alignment; a run this close to a column gutter's edge is on
 *  its side (`./document-headings.ts`, a value until 11/12/2026 read from `layout/tolerances.ts` by
 *  `extractor/pdf-document-scale.ts`, the same 1 pt). */
export const SAME_LINE_PT = 1;

/** Font sizes are compared rounded to this many points (one body comes out at 6.499 and 6.501). Copied on 11/12/2026
 *  from `layout/mode.ts`, where it was shared by six families; now this family's own. */
export const SIZE_STEP_PT = 0.25;
