/** What cannot be decided page by page: which lines are page furniture, which sizes are headings, and where the column
 *  cut falls for the whole document.
 *  NOT here: the rules themselves (`furniture/page-furniture.ts`, `headings/heading-sizes.ts`, `columns/gutter.ts`), nor
 *  the scale of a single page (`headings/page-scale.ts`), nor anything else about a single page (`extractor/pdf.ts`). */

import type { PaintedBox } from "../layout/hidden-repaints";
import { detectColumnGutter, findDocumentColumnCut, findDocumentColumnCuts, rankDocumentCuts } from "../columns";
import { findGridCuts } from "../columns";
import { classifySizes, findBodySize, letterCount, pageBodySizesOf, type HeadingLevel } from "../headings";
import { isInBand, type GridBand } from "../layout/grid-band";
import { roundToStep } from "../layout/mode";
import { detectPageFurniture, detectRepeatedHeadBlocks } from "../furniture";
import { groupItemsIntoLines } from "../lines";
import { computeMinimum } from "../lib/extent";
import { toFragment } from "./pdf-model";

/** Font sizes are compared rounded to this many points. Copied on 11/12/2026 from `layout/mode.ts`; the document's
 *  scale keeps its own until it joins the headings. */
const SIZE_STEP_PT = 0.25;
import type { PdfTextRun } from "./pdf-source";
import { SAME_LINE_PT } from "../layout/tolerances";

export type { GridBand };

/** The decisions that hold for the whole document. */
export interface DocumentScale {
  // Page furniture is published nowhere. Tried then dropped: publishing it once at the foot of the page.
  headingLevelOf: (size: number) => HeadingLevel | undefined;
  /** Whether a size belongs to the document's BODY class — never true when the
   *  headings abstain because the prose is not representative (see below). */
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
  /** Is this token written whole somewhere in the document (`documentWordsOf`)? */
  isDocumentWord: (token: string) => boolean;
}

/** Which signal says "columns". The column cut is decided for the whole document, never per page: page by page, two
 *  pages of identical geometry came out one split and the other braided. Furniture is removed first.
 *  `gutter` is the white band nothing crosses, blind as soon as a piece of furniture closes it. `width` and `characters`
 *  read the repeated left edges of the blocks, proven by equal widths or by close character counts.
 *  `gutter` stays the default until the three have been compared on published pages. */
export type ColumnEvidence = "gutter" | "width" | "characters";

/** The document's dominant column cut, and all its cuts ascending. */
interface DocumentCuts {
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
const documentGutters = (
  items: readonly (readonly PdfTextRun[])[],
  furniture: ReadonlySet<PdfTextRun>,
  evidence: ColumnEvidence,
): DocumentCuts => {
  const pages = items.map((rawItems) => rawItems.filter((run) => !furniture.has(run)));
  if (evidence !== "gutter") return gridOfDocument(pages, evidence);
  return { cut: findDocumentColumnCut(pages), all: findDocumentColumnCuts(pages) };
};

/** The runs of the lines that overlap their page's column gutter (`decideDocumentScale`, third exclusion). */
const gutterStraddlers = (linesByPage: readonly PdfTextRun[][][]): Set<PdfTextRun> => {
  const straddlesGutter = new Set<PdfTextRun>();
  linesByPage.forEach((lines) => {
    const gutter = detectColumnGutter(lines.map((line) => line.map(toFragment)));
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

/** The leftmost and rightmost edges of the body-size text of the whole document, furniture and detected grids excluded. */
const bodyTextAreaOf = (
  items: readonly PdfTextRun[][],
  bandsByPage: readonly (readonly GridBand[])[],
  furniture: ReadonlySet<PdfTextRun>,
  isBodySize: (size: number) => boolean,
): { left: number; right: number } | undefined => {
  let areaLeft = Infinity;
  let areaRight = -Infinity;
  for (const [pageIndex, pageItems] of items.entries()) {
    const bands = bandsByPage[pageIndex] ?? [];
    for (const run of pageItems) {
      if (furniture.has(run) || run.isRotated || run.text.trim().length === 0 || !isBodySize(run.fontSize)) continue;
      if (isInBand(run.y + run.fontSize / 2, bands)) continue;
      areaLeft = Math.min(areaLeft, run.x);
      areaRight = Math.max(areaRight, run.x + run.width);
    }
  }
  return areaRight > areaLeft ? { left: areaLeft, right: areaRight } : undefined;
};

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
  /** `fillsByPage` is no longer read: the option stays so that the calls do not break. `evidence`: the signal that
   *  says "columns". Both sit in one object with no default value: six positional parameters pass `max-params`, and
   *  a default in the destructuring is a branch that passes `complexity`. */
  { evidence }: { fillsByPage: ReadonlyMap<number, readonly PaintedBox[]>; evidence: ColumnEvidence },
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
      text: line.map((run) => run.text).join(""),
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

  // Heading sizes are decided for the whole document, never per page: the body of one page is not the body of the
  // document, and the same heading would get two levels. Two exclusions: furniture (a footer copyright is no
  // heading) and grids (the sizes of a table say nothing of the prose).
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
  const straddlesGutter = gutterStraddlers(linesByPage);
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

  const gutters = documentGutters(items, furniture, evidence);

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
  const headingLevelOf = (size: number): HeadingLevel | undefined =>
    classes.levels.get(roundToStep(size, SIZE_STEP_PT));
  const isBodySize = (size: number): boolean => classes.body.has(roundToStep(size, SIZE_STEP_PT));

  // THE BODY TEXT AREA, measured on the whole DOCUMENT: the margins hold for every page, and a page carrying only a
  // centred title would otherwise define its area as that title. No constant: the leftmost and rightmost edges of the
  // body-size text, furniture and detected grids excluded.
  const bodyTextArea = bodyTextAreaOf(items, bandsByPage, furniture, isBodySize);

  return {
    headingLevelOf,
    isBodySize,
    pageBodySizes: pageBodySizesOf(items),
    gutterCut: gutters.cut,
    gutterCuts: gutters.all,
    bodyTextArea,
    isDocumentWord: documentWordsOf(items),
  };
};

/** The tokens the document writes, read run by run (a run never spans two lines): what a cell asks before joining a
 *  word it cut without a hyphen (`tables/render/cell-text.ts#isCutWord`). A word a producer splits across two runs is missing,
 *  so the cell abstains: the safe side. */
const documentWordsOf = (items: readonly PdfTextRun[][]): ((token: string) => boolean) => {
  const words = new Set(items.flat().flatMap((run) => run.text.split(/\s+/u)));
  return (token) => words.has(token);
};
