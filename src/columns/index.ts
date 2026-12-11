/** The column module, its ONE entry (10/12/2026): where a page or a document cuts into columns, the column zones of a
 *  page and the article verdict. Its thresholds are its own (`./rules.ts` and beside each file); nothing outside reads
 *  them. Held by `../module-boundaries.test.ts`. */
export { findGridCuts } from "./column-grid";
export {
  detectColumnGutter,
  hasRepeatedSecondRhythm,
  looksLikeTextColumns,
  measureVerticalRhythm,
  proseColumnRules,
} from "./column-discriminant";
export { findDocumentColumnCut, findDocumentColumnCuts, rankDocumentCuts } from "./gutter";
export type { ColumnLine, ColumnText } from "./page-columns";
export { isArticleDocument, isProseColumn } from "./pdf-article-verdict";
export { pageColumnCut, type ColumnCut } from "./pdf-column-cut";
export { declaredZones, isProse, pageColumnsOf, rowsMeet } from "./pdf-page-columns";
export { cutAt, type RowsMeet } from "./pdf-zone-tree";
