/** The page-furniture module, its ONE entry (10/12/2026): which lines repeat from page to page as running headers,
 *  footers and page numbers, and the repeated head blocks. Its thresholds are its own (`./rules.ts` and beside its
 *  code). Held by `../module-boundaries.test.ts`. */
export { detectPageFurniture, detectRepeatedHeadBlocks, type PageLine, type TableBand } from "./page-furniture";
