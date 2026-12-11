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

/** Above this share of the page, a fill or a shading is the paper (a page background), not a visible mark: the columns,
 *  which read the visible marks, decide it. Nothing outside reads the share: the page walk of the table detector
 *  (`tables/detect/pdf-table-detector.ts#walkPage`) is handed the AREA (`./column-discriminant.ts#paperAreaOf`) through the page assembly
 *  (`extractor/pdf-open.ts#PAGE_SIGNAL_RULES`, 11/12/2026) and hands it to the collector (`extractor/pdf-visible-marks.ts`).
 *  Moved, value unchanged, from the decoder stage then the tables on 11/12/2026: a layout judgement, the columns'. Starting value to calibrate: the page backgrounds seen cover the whole
 *  page (1.0); the largest real panel seen, a half page. `figures/vector-figures.ts#BACKGROUND_SHARE` holds its own. */
export const PAPER_SHARE = 0.8;

/** A single line with text on both sides of a painted cell edge is ENOUGH to cut the band above a grid there
 *  (`./column-discriminant.ts#cutAlongInkedEdges`), and this is not a low threshold out of optimism. What proves the
 *  separation is the INK — a really painted cell edge —, not the number of lines. The count only answers "is there
 *  anything to untangle", and a single straddling line is already a wrong sentence published (a field label glued to
 *  the value of the neighbouring block). Moved, value unchanged, from the table detector on 11/12/2026. */
export const MIN_STRADDLING_LINES = 1;
