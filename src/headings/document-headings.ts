/** The heading classes of the WHOLE document: which sizes are headings and of which level, which sizes are its body.
 *  Decided once, never per page: the body of one page is not the body of the document, and the same heading would get
 *  two levels. Three kinds of text leave the size distribution: furniture (a footer copyright is no heading), grids
 *  (the sizes of a table say nothing of the prose) and the lines across a column gutter.
 *  In the heading module since 11/12/2026 (split from `extractor/pdf-document-scale.ts`, which still gathers the
 *  document's decisions): the distribution, its exclusions and the abstention are heading rules, read by no other
 *  family. NOT here: which lines are furniture (`furniture/`), where a page's gutter stands (the caller hands
 *  `columns/column-discriminant.ts#detectColumnGutter`), the classes themselves (`./heading-sizes.ts#classifySizes`). */

import type { PdfTextRun } from "../extractor/pdf-source";
import { isInBand, type GridBand } from "../layout/grid-band";
import { roundToStep } from "../layout/mode";
import { classifySizes, findBodySize, type HeadingLevel } from "./heading-sizes";
import { letterCount } from "./page-scale";
import { SAME_LINE_PT, SIZE_STEP_PT } from "./rules";

/** The heading decisions that hold for the whole document. */
export interface DocumentHeadings {
  readonly headingLevelOf: (size: number) => HeadingLevel | undefined;
  /** Whether a size belongs to the document's BODY class: never true when the headings abstain because the prose is
   *  not representative (see `decideDocumentHeadings`). */
  readonly isBodySize: (size: number) => boolean;
}

/** Where a page's column gutter stands, from its lines; `undefined` when it has none. */
export type GutterOfLines = (lines: readonly PdfTextRun[][]) => { start: number; end: number } | undefined;

/** The runs of the lines that overlap their page's column gutter (the third exclusion). */
const gutterStraddlers = (linesByPage: readonly PdfTextRun[][][], gutterOf: GutterOfLines): Set<PdfTextRun> => {
  const straddlesGutter = new Set<PdfTextRun>();
  linesByPage.forEach((lines) => {
    const gutter = gutterOf(lines);
    if (gutter === undefined) return;
    for (const line of lines) {
      const inked = line.filter((run) => run.text.trim().length > 0);
      const hasLeft = inked.some((run) => run.x + run.width <= gutter.start + SAME_LINE_PT);
      const hasRight = inked.some((run) => run.x >= gutter.end - SAME_LINE_PT);
      if (hasLeft && hasRight) for (const run of inked) straddlesGutter.add(run);
    }
  });
  return straddlesGutter;
};

/** The document's heading classes, from its runs (`items`, by page), their lines (`linesByPage`), the grid bands of
 *  each page, the furniture runs and the gutter reader. */
export const decideDocumentHeadings = (
  items: readonly PdfTextRun[][],
  linesByPage: readonly PdfTextRun[][][],
  bandsByPage: readonly (readonly GridBand[])[],
  { furniture, gutterOf }: { furniture: ReadonlySet<PdfTextRun>; gutterOf: GutterOfLines },
): DocumentHeadings => {
  // The sizes come from the items already read: counting glyphs would cost a second read of the operator stream.
  const charsBySize = new Map<number, number>();
  const lettersBySize = new Map<number, number>();
  const pagesBySize = new Map<number, Set<number>>();
  /** The same distribution over all the text, table bands included: it only tells whether the prose outside the
   *  tables still represents the document. */
  const charsBySizeAll = new Map<number, number>();
  // Third exclusion: the lines that overlap a column gutter. A block set side by side carries no heading: two bands
  // at the top of a page are a letterhead, not a section. No threshold: overlapping is a yes or no. The line leaves
  // the distribution, not only the classification, or its size would stay a heading class no line lives in.
  const straddlesGutter = gutterStraddlers(linesByPage, gutterOf);
  items.forEach((rawItems, pageIndex) => {
    const bands = bandsByPage[pageIndex] ?? [];
    for (const run of rawItems) {
      if (furniture.has(run) || straddlesGutter.has(run)) continue;
      const characters = run.text.replace(/\s/g, "").length;
      if (characters === 0 || !(run.fontSize > 0)) continue;
      const size = roundToStep(run.fontSize, SIZE_STEP_PT);
      charsBySizeAll.set(size, (charsBySizeAll.get(size) ?? 0) + characters);
      const middle = run.y + run.fontSize / 2;
      if (isInBand(middle, bands)) continue;
      charsBySize.set(size, (charsBySize.get(size) ?? 0) + characters);
      lettersBySize.set(size, (lettersBySize.get(size) ?? 0) + letterCount(run.text));
      const pages = pagesBySize.get(size) ?? new Set<number>();
      pages.add(pageIndex);
      pagesBySize.set(size, pages);
    }
  });

  // Nothing is ranked when the prose left is not the body of the document: a table that swallows the page leaves
  // crumbs (two legal notices in a footer), and the body computed on them is wrong. No constant: the body measured
  // outside the tables is compared with the body measured on all the text, and when they differ the headings
  // abstain. Tried then dropped: a minimum count of lines, since a body of two lines at the real body size is valid.
  const proseClasses = classifySizes(charsBySize, undefined, { pageCount: items.length, lettersBySize, pagesBySize });
  const proseIsRepresentative =
    proseClasses.bodySize !== undefined && proseClasses.bodySize === findBodySize(charsBySizeAll);
  const classes = proseIsRepresentative
    ? proseClasses
    : { body: new Set<number>(), levels: new Map<number, HeadingLevel>() };
  return {
    headingLevelOf: (size) => classes.levels.get(roundToStep(size, SIZE_STEP_PT)),
    isBodySize: (size) => classes.body.has(roundToStep(size, SIZE_STEP_PT)),
  };
};
