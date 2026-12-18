/** The scale of ONE page, decided on its own sizes within the document's: its heading levels, its body band, its small
 *  text; and the sizes that are the body of some page of the document.
 *  NOT here: the document's own classes (`./heading-sizes.ts#classifySizes`, called by
 *  `./document-headings.ts#decideDocumentHeadings`), page furniture and column cuts.
 *  Called by: `extractor/pdf.ts` (each page), `extractor/pdf-document-scale.ts` (`pageBodySizesOf`). Out of
 *  `pdf-document-scale.ts` on 10/12/2026, when the headings became a module. */
import { roundToStep } from "../util";
import { SIZE_STEP_PT } from "./rules";
import type { PdfTextRun } from "../extractor/pdf-source";
import { DEFAULT_HEADING_SIZE_RATIO, findBodySize, MAX_LEVEL, type HeadingLevel } from "./heading-sizes";

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** The heading level of a size on a page; `isRunning`, see `PageScale.headingLevelOf`. */
export type HeadingLevelReader = (size: number, isRunning?: boolean) => HeadingLevel | undefined;

/** What the page scale reads of the document's decisions (`extractor/pdf-document-scale.ts#DocumentScale`). */
export interface DocumentSizes {
  headingLevelOf: (size: number) => HeadingLevel | undefined;
  isBodySize: (size: number) => boolean;
  pageBodySizes: ReadonlySet<number>;
}

/**
 * The styles of a page are decided per page, on the size of each fragment, without undoing the document's hierarchy.
 * The page's body is the size that carries the most letters; it is never a title there, nor is a size within
 * `DEFAULT_HEADING_SIZE_RATIO` of it. Below the body by at least `SMALL_TEXT_RATIO`: small text.
 *
 * A title of the page is a size above the page's body by that ratio, whether the document ranks it or not: a
 * masthead seen once stays a paragraph on the document's scale. The titles of the page are ranked by size; a
 * document class holds one rank, and so do two lone sizes within the ratio of each other. The level is the rank,
 * never above the level the document gives: a page that holds only `h3` sections keeps them `h3`.
 *
 * Accepted cost: lone lines at the ratio to 1.5 times the body become titles, and sections set at the body size (bold
 * alone) or under the ratio are not found. A page with fewer letters than this has no body (a cover, a lone title)
 * and keeps the document's scale as it is.
 */
export const MIN_PAGE_BODY_LETTERS = 400;

/** SMALL TEXT IS THIS MANY TIMES UNDER THE PAGE'S BODY. It stayed at 1.2 when the heading ratio went to 1.15
 *  (15/12/2026): on 02-policing p98-p100 (body 14.04), items opening on 12 pt small capitals (1.17 under) were marked
 *  small whole. Starting value to calibrate: the small population measured then is footnotes and page numbers at 1.2
 *  and more under the body; small capitals and links at 1.17. */
const SMALL_TEXT_RATIO = 1.2;

/** A SIZE WITH FEWER LETTERS THAN THIS ON THE PAGE TAKES NO RANK: a two-letter drop cap would take a rank of its own
 *  between the title and the masthead. A title has words. */
export const MIN_RANK_LETTERS = 3;

/** The scale of one page: its heading levels, its body band and its small text. */
export interface PageScale {
  /** `isRunning`: the line is a running header or footer, read on the DOCUMENT's scale first: a size the document does not
   *  rank is no heading there, however small the page's own body. 55-PA p31 and p32 (18/12/2026): the running head in
   *  8.52 pt over pages of 7 pt tables came out as a heading, on these two pages of the 41 it stands on. A running line
   *  the document ranks (a title repeated on each page) keeps the page's level. */
  headingLevelOf: HeadingLevelReader;
  isBodySize: (size: number) => boolean;
  /** Smaller than the page's body by at least the heading ratio: « Small text ». */
  isSmallSize: (size: number) => boolean;
}

/** How many letters and digits a text holds. */
export const letterCount = (text: string): number => {
  let letters = 0;
  for (const character of text) if (LETTER_OR_DIGIT.test(character)) letters++;
  return letters;
};

/** Letters and digits per quarter-point size on a page, rotated runs left out. */
const lettersBySizeOf = (items: readonly PdfTextRun[]): Map<number, number> => {
  const charsBySize = new Map<number, number>();
  for (const run of items) {
    if (run.isRotated || run.text.trim().length === 0) continue;
    const letters = letterCount(run.text);
    const size = roundToStep(run.fontSize, SIZE_STEP_PT);
    charsBySize.set(size, (charsBySize.get(size) ?? 0) + letters);
  }
  return charsBySize;
};

/** The ranks of a page's title sizes, largest first: a size of the same document class as the rank's first joins it; a
 *  lone size within the ratio of a lone first joins it too. The level is the rank, never above the document's. */
const rankedLevels = (
  titles: readonly number[],
  documentLevelOf: (size: number) => HeadingLevel | undefined,
  ratio: number,
): Map<number, HeadingLevel> => {
  const levels = new Map<number, HeadingLevel>();
  let rank = 0;
  let first: number | undefined;
  for (const size of titles) {
    const documentLevel = documentLevelOf(size);
    const isSameClass = first !== undefined && documentLevel !== undefined && documentLevelOf(first) === documentLevel;
    const isSameLone =
      first !== undefined &&
      documentLevel === undefined &&
      documentLevelOf(first) === undefined &&
      first / size < ratio;
    if (!isSameClass && !isSameLone) {
      rank += 1;
      first = size;
    }
    levels.set(size, Math.min(Math.max(rank, documentLevel ?? 1), MAX_LEVEL) as HeadingLevel);
  }
  return levels;
};

/** THE BODY OF EACH PAGE, as `scaleOfPage` measures it (raw items, turned runs left out): a size that is the body of one
 *  page is body text of this document, whatever the document-wide classes made of it. */
export const pageBodySizesOf = (items: readonly (readonly PdfTextRun[])[]): Set<number> => {
  const sizes = new Set<number>();
  for (const rawItems of items) {
    const letters = lettersBySizeOf(rawItems);
    const body = findBodySize(letters);
    if (body !== undefined && (letters.get(body) ?? 0) >= MIN_PAGE_BODY_LETTERS) sizes.add(body);
  }
  return sizes;
};

/** The scale of one page, decided on its own sizes within the document's (see `MIN_PAGE_BODY_LETTERS`). */
export const scaleOfPage = (items: readonly PdfTextRun[], scale: DocumentSizes): PageScale => {
  const charsBySize = lettersBySizeOf(items);
  const body = findBodySize(charsBySize);
  // A page without a body keeps the document's scale, but a size that is the body of another page stays no title there
  // either (02-policing p101: the last line of a sentence set in that page body).
  if (body === undefined || (charsBySize.get(body) ?? 0) < MIN_PAGE_BODY_LETTERS)
    return {
      ...scale,
      headingLevelOf: (size) =>
        scale.pageBodySizes.has(roundToStep(size, SIZE_STEP_PT)) ? undefined : scale.headingLevelOf(size),
      isSmallSize: () => false,
    };
  const ratio = DEFAULT_HEADING_SIZE_RATIO;
  // A size the document ranks stays a title on every page; only the body band of this page demotes it. Tried then
  // dropped: the gate "at least the ratio above the page's body" for ranked sizes too, which lost the sections set
  // just under the ratio. A size the document does not rank must pass that gate.
  //
  // AND A SIZE THAT IS THE BODY OF A PAGE OF THE DOCUMENT IS A HEADING ON NO PAGE (`pageBodySizes`). On pages in four
  // columns, almost every line of the true body size may overlap the gutter and drop out of the document's distribution
  // (`./document-headings.ts`, third exclusion), so a smaller size becomes the document's body and the true one a heading
  // class: a page set in it would come out as headings, sentence by sentence. A size that carries the body of a whole
  // page is not a heading style; the page reads it as paragraphs.
  // TRIED THEN DROPPED: "a size of the document's body BAND (`isBodySize`) is never a heading": real sections set just
  // above the body sit inside the band and were all lost. The band is too wide; the measured body of a page is not.
  const isTitle = (size: number): boolean => {
    if (scale.pageBodySizes.has(size)) return false;
    return scale.headingLevelOf(size) !== undefined
      ? !(size < body * ratio && size * ratio > body)
      : size >= body * ratio;
  };
  const titles = [...charsBySize.entries()]
    .filter(([size, letters]) => letters >= MIN_RANK_LETTERS && isTitle(size))
    .map(([size]) => size)
    .sort((a, b) => b - a);
  const levels = rankedLevels(titles, scale.headingLevelOf, ratio);
  return {
    headingLevelOf: (size, isRunning = false) =>
      isRunning && scale.headingLevelOf(size) === undefined ? undefined : levels.get(roundToStep(size, SIZE_STEP_PT)),
    isBodySize: (size) => {
      const quarter = roundToStep(size, SIZE_STEP_PT);
      return quarter < body * ratio && quarter * ratio > body;
    },
    isSmallSize: (size) => roundToStep(size, SIZE_STEP_PT) * SMALL_TEXT_RATIO <= body,
  };
};
