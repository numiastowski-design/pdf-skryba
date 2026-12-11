/** The tokens the document writes, read run by run (a run never spans two lines): what a cell asks before joining a
 *  word it cut without a hyphen (`./cell-text.ts#isCutWord`). A word a producer splits across two runs is missing, so
 *  the cell abstains: the safe side.
 *  In the tables module since 11/12/2026 (split from `extractor/pdf-document-scale.ts`, which still gathers the
 *  document's decisions): read by the cells alone. */

import type { PdfTextRun } from "../../extractor/pdf-source";

/** Is this token written whole somewhere in the document? */
export const documentWordsOf = (items: readonly PdfTextRun[][]): ((token: string) => boolean) => {
  const words = new Set(items.flat().flatMap((run) => run.text.split(/\s+/u)));
  return (token) => words.has(token);
};
