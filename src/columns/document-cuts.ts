/** Where the columns are cut for the WHOLE document, never per page: page by page, two pages of identical geometry came
 *  out one split and the other braided. Furniture is removed first.
 *  In the column module since 11/12/2026 (split from `extractor/pdf-document-scale.ts`, which still gathers the
 *  document's decisions): the choice of evidence and the document-wide cut are column rules.
 *  NOT here: the cuts of one page (`./gutter.ts`, `./column-grid.ts`), which lines are furniture (`furniture/`). */

import type { PdfTextRun } from "../extractor/pdf-source";
import { findGridCuts } from "./column-grid";
import { findDocumentColumnCut, findDocumentColumnCuts, rankDocumentCuts } from "./gutter";

/** Which signal says "columns". `gutter` is the white band nothing crosses, blind as soon as a piece of furniture closes
 *  it. `width` and `characters` read the repeated left edges of the blocks, proven by equal widths or by close character
 *  counts. `gutter` stays the default until the three have been compared on published pages. */
export type ColumnEvidence = "gutter" | "width" | "characters";

/** The document's dominant column cut, and all its cuts ascending (a four-column page holds three). */
export interface DocumentCuts {
  readonly cut: number | undefined;
  readonly all: readonly number[];
}

/** The grid, for the two kinds of evidence that are not the gutter: only the evidence changes, the decision stays
 *  document-wide. */
const gridOfDocument = (
  pages: readonly (readonly PdfTextRun[])[],
  evidence: Exclude<ColumnEvidence, "gutter">,
): DocumentCuts => {
  const { all, dominant } = rankDocumentCuts(pages, (page) => findGridCuts(page, evidence));
  return { cut: dominant, all };
};

/** The document's column cuts on the chosen evidence, furniture left out. */
export const documentColumnCuts = (
  items: readonly (readonly PdfTextRun[])[],
  furniture: ReadonlySet<PdfTextRun>,
  evidence: ColumnEvidence,
): DocumentCuts => {
  const pages = items.map((rawItems) => rawItems.filter((run) => !furniture.has(run)));
  if (evidence !== "gutter") return gridOfDocument(pages, evidence);
  return { cut: findDocumentColumnCut(pages), all: findDocumentColumnCuts(pages) };
};
