/** The page-furniture module, its ONE entry (10/12/2026): which lines repeat from page to page as running headers,
 *  footers and page numbers, the repeated head blocks, and the text outside the page its crop marks draw
 *  (`./pdf-trim-marks.ts`). Its thresholds are its own (`./rules.ts` and beside its
 *  code). Held by `../module-boundaries.test.ts`. */
export { dropOutsideTrim, findTrimBox, withTrimRemovals } from "./pdf-trim-marks";
export { detectPageFurniture, detectRepeatedHeadBlocks, type PageLine, type TableBand } from "./page-furniture";
export { pageNumberBesideBlock, runningFootOf } from "./page-foot";
