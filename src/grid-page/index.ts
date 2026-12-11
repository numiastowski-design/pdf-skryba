/** The grid-page module, its ONE entry (11/12/2026): a page read on its 5 mm grid, a TRIAL of 09/12/2026. Where the
 *  lines fall on the grid (`./pdf-grid-rows.ts`), what a page's sections become and which column cuts leave a page to
 *  the grid (`./pdf-grid-page.ts`). Its thresholds stay beside their code, so there is no `rules.ts`. Held by
 *  `../module-boundaries.test.ts`. Called by: `extractor/pdf-page-stages.ts#gridPage`.
 *  A module of its own: no family owned this way of reading a page (the rows read declared row zones, the tables a
 *  ruled or aligned grid, the columns a gutter). */
export { cutsLeaveGrid, gridPageBlocks } from "./pdf-grid-page";
