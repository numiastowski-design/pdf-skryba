/** What cannot be decided page by page, gathered: which lines are page furniture, which sizes are headings, where the
 *  column cut falls, the body text area and the document's words, for the whole document.
 *  Stays outside the modules on purpose (11/12/2026): pure assembly. Each decision lives in its family and is called
 *  from here — the furniture (`furniture/page-furniture.ts`), the heading classes (`headings/document-headings.ts`),
 *  the column cuts (`columns/document-cuts.ts`), the body text area (`paragraphs/body-text-area.ts`), the words a cell
 *  may join (`tables/render/document-words.ts`) — so this file holds no threshold. Its heading size step, a copy
 *  waiting for the headings, left with them that day.
 *  NOT here: the scale of a single page (`headings/page-scale.ts`), nor anything else about a single page
 *  (`extractor/pdf.ts`). */

import { detectColumnGutter, documentColumnCuts, type ColumnEvidence } from "../columns";
import { decideDocumentHeadings, pageBodySizesOf, type HeadingLevel } from "../headings";
import type { GridBand } from "../layout";
import { detectPageFurniture, detectRepeatedHeadBlocks } from "../furniture";
import { groupItemsIntoLines, separatorBefore } from "../lines";
import { computeMinimum } from "../util";
import { bodyTextAreaOf } from "../paragraphs";
import { documentWordsOf } from "../tables";
import { toFragment, type PositionedItem } from "../model";
import type { PdfTextRun } from "./pdf-source";

export type { ColumnEvidence, GridBand };

/** The decisions that hold for the whole document. */
export interface DocumentScale {
  // Page furniture is published nowhere. Tried then dropped: publishing it once at the foot of the page.
  headingLevelOf: (size: number) => HeadingLevel | undefined;
  /** Whether a size belongs to the document's BODY class — never true when the
   *  headings abstain because the prose is not representative (`headings/document-headings.ts`). */
  isBodySize: (size: number) => boolean;
  /** The sizes (quarter-point) that are the BODY of at least one page of the document — the size carrying the most
   *  letters on a page that has `MIN_PAGE_BODY_LETTERS` of them, the measure `headings/page-scale.ts#scaleOfPage` makes. Such a size is never a
   *  title on any page (see `headings/page-scale.ts`). */
  pageBodySizes: ReadonlySet<number>;
  /** The dominant abscissa where the columns are cut, if any: for the decisions that know only two bands. */
  gutterCut: number | undefined;
  /** All the cuts of the document, ascending (a four-column page holds three): for the reading in bands. */
  gutterCuts: readonly number[];
  /** The horizontal reach of the document's body text — the last-resort
   *  container of the centred-pair rule (`paragraphs/pdf-line-breaks.ts`). Undefined when
   *  there is no body class. */
  bodyTextArea: { left: number; right: number } | undefined;
  /** Is this token written whole somewhere in the document (`tables/render/document-words.ts`)? */
  isDocumentWord: (token: string) => boolean;
}

/** The runs of every line `isFurniture` names. */
const furnitureRuns = (
  linesByPage: readonly PdfTextRun[][][],
  isFurniture: (pageIndex: number, lineIndex: number) => boolean,
): Set<PdfTextRun> => {
  const furniture = new Set<PdfTextRun>();
  linesByPage.forEach((lines, pageIndex) => {
    lines.forEach((line, lineIndex) => {
      if (isFurniture(pageIndex, lineIndex)) for (const run of line) furniture.add(run);
    });
  });
  return furniture;
};

/** The decisions that hold for the whole document: furniture, heading classes, column cuts, body text area. */
export const decideDocumentScale = (
  items: readonly PdfTextRun[][],
  bandsByPage: readonly (readonly GridBand[])[],
  /** The page heights (MediaBox): the page-edge exceptions of the furniture rules need them. */
  pageHeights: readonly number[] = [],
  /** The y of each page's bottom edge in user space (`view[1]`): band tests are made relative to it. */
  pageBottoms: readonly number[] = [],
  /** `evidence`: the signal that says "columns", in an object with no default value (a default in the destructuring
   *  is a branch that passes `complexity`). The fills of each page it once read are gone (11/12/2026). */
  { evidence }: { evidence: ColumnEvidence },
): DocumentScale => {
  // Page furniture is recognised once for the whole document: the proof of a footer is that it comes back at the
  // same place on another page. The rules receive the bands of the detected tables: a table header repeats from
  // page to page too, and must never be taken for furniture.
  const linesByPage = items.map((pageItems) => groupItemsIntoLines(pageItems));
  const pageLines = linesByPage.map((lines) =>
    lines.map((line) => ({
      y: line[0]!.y,
      x: computeMinimum(line, (run) => run.x),
      size: line[0]!.fontSize,
      // The line's text as the page publishes it, its word gaps read as spaces: glued, « soins 1 / 17 » read « soins1 /17 »
      // and its page counter was no counter (23-inca, 16/12/2026).
      text: line.map((run, index) => separatorBefore(line, index) + run.text).join(""),
    })),
  );

  // Two rules, distinct on purpose: furniture is a repetition at the same place, a repeated head block is a text
  // already seen earlier in the document. The second is the riskier one.
  const furnitureByPage = detectPageFurniture(pageLines, bandsByPage, pageHeights, pageBottoms);
  const repeatedByPage = detectRepeatedHeadBlocks(pageLines, bandsByPage, pageHeights, pageBottoms);

  const furniture = furnitureRuns(
    linesByPage,
    (pageIndex, lineIndex) =>
      furnitureByPage[pageIndex]?.[lineIndex] === true || repeatedByPage[pageIndex]?.[lineIndex] === true,
  );

  // THE ONE PLACE A RUN LEARNS IT IS FURNITURE, for every stage that lays the page out after this: the paragraphs keep
  // a running header or footer as its own paragraph, out of any list (16/12/2026).
  for (const run of furniture) {
    const marked: PositionedItem = run;
    marked.isFurniture = true;
  }

  const { headingLevelOf, isBodySize } = decideDocumentHeadings(items, linesByPage, bandsByPage, {
    furniture,
    gutterOf: (lines) => detectColumnGutter(lines.map((line) => line.map(toFragment))),
  });
  const gutters = documentColumnCuts(items, furniture, evidence);

  return {
    headingLevelOf,
    isBodySize,
    pageBodySizes: pageBodySizesOf(items),
    gutterCut: gutters.cut,
    gutterCuts: gutters.all,
    bodyTextArea: bodyTextAreaOf(items, bandsByPage, furniture, isBodySize),
    isDocumentWord: documentWordsOf(items),
  };
};
