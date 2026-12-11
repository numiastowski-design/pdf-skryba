/** The grid detection's own rules (split from `../rules.ts` on 11/12/2026): read by `./` alone
 *  (`../rules-stages.test.ts`). Imports nothing. */

/** Above this share of the page, a fill or a shading is the paper (a page background), not a visible mark: the page
 *  walk that collects the marks for every family (`./pdf-table-detector.ts#walkPage`) decides it, and hands the
 *  collector the area (`extractor/pdf-visible-marks.ts`). Moved, value unchanged, from the decoder stage on 11/12/2026:
 *  a layout judgement, not a decoding fact. Starting value to calibrate: the page backgrounds seen cover the whole
 *  page (1.0); the largest real panel seen, a half page. `figures/vector-figures.ts#BACKGROUND_SHARE` holds its own. */
export const PAPER_SHARE = 0.8;

/** A stroke must span at least this fraction of a grid band or extent to count as part of it. Taken from
 *  `layout/tolerances.ts#MIN_COVERAGE`; now the tables' own. */
export const MIN_COVERAGE = 0.6;
