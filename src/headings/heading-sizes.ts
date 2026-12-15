/** A document's heading levels drawn from its font sizes alone: the body size (the dominant one), every size at least
 *  T times it is a heading, and its level is the rank of its size among the heading sizes.
 *  Not here: the per-PAGE scale built on top (`./page-scale.ts#scaleOfPage`), the abstention when the
 *  prose is not representative (`./document-headings.ts`), nor what a heading becomes in the document
 *  (`paragraphs/pdf-paragraphs.ts`). */

import { findMode } from "../util";

/**
 * WHY IT EXISTS. A reader that finds no heading loses more than structure: a long page with no headings is unusable
 * to a screen reader and to a table of contents (WCAG 1.3.1, 2.4.6).
 *
 * THE RULE: compare each size to the BODY size, not to its neighbour. The body is the dominant size. A size at least
 * T times the body is a heading; its level is its rank among the distinct heading sizes.
 *
 * TRIED AND MEASURED DEAD, so nobody returns to it:
 *
 *  · Cutting the sorted sizes where two NEIGHBOURS differ by a ratio, built on twelve hand-written fixtures whose
 *    gaps happened to sit in the free interval 1.13 to 1.27. On real Word exports the ladder is continuous: one has
 *    11 · 12 · 14 · 16 · 18 · 20 · 30, every neighbour ratio under 1.2, so the chain merged 12 to 20 into the body
 *    and only the cover size stayed a heading: 16 of 74 headings found, 63 once compared to the body.
 *  · One fixed reference for "above the body is a heading" at ratio 1: it held on no ladder, a dense bulletin put the
 *    mode at 6.0 and promoted almost everything. The body-relative ratio T above is not that: it needs a distance,
 *    not just "above".
 *  · The order of first appearances: mute on five documents of eight, wrong on two of the three where it speaks.
 *  · A silhouette score on repeated discrete sizes: it rewards one class per size.
 *  · A decision tree and a 14-4-1 network on per-line features: neither beats size / body >= 1.2, and neither is
 *    embedded.
 *  · (14/12/2026) A « coloured heading » case family: a body-size line in a colour far from the body's, three distinct
 *    lines to a style, short, outside grids. On the 80 PDFs of the fixtures, against the page: 234 headings gained,
 *    51 false ones (chart titles, figure captions, contents entries), each a further family to write. Dropped on the
 *    owner's word: « we don't really care about titles. if a sentence is bold and big in pdf and stays bold and big
 *    in confluence it's good ». Its specimen, 10-lpc (red 12 pt headings over an 11.04 pt body), publishes them as
 *    paragraphs, text whole; their colour is not published (a written limit of the app).
 *
 * WRITTEN LIMITS OF THE BODY-RELATIVE RULE, accepted with it:
 *  · On a real school report (body 6.5) the sizes 8, 9 and 10, fields of a header block, are at least the ratio times the body
 *    and become headings. Pinned in `heading-sizes.test.ts`.
 *  · A size used by one glyph WITH a letter or digit still takes a rank of its own and shifts the levels below it; a
 *    symbol-only size does not (see SYMBOL SIZES on `classifySizes`).
 *  · Headings at the body size (bold or capitals only) are invisible to size alone: 48 of the 156 headings measured.
 */

/**
 * A size is a heading when it is at least this many times the BODY size (the dominant size of the document's prose).
 *
 * **STARTING VALUE TO CALIBRATE.** Measured on seven real Word 365 exports (truth = the .docx's declared headings,
 * lines read by this PDF reader, tables and table-of-contents repeats left out):
 *
 *   population  n     size / body
 *   headings    156   min 0.92 · p10 1.00 · median 1.28 · p90 1.82   (48 are
 *                     under 1.05: bold or capitals at the body size, which size
 *                     alone cannot find; the 78 French ones all sit at 1.09 or more)
 *   paragraphs  620   median 1.00 · p99 1.00 · max 1.33   (5 are at 1.05 or more:
 *                     a salutation, a form title, two callouts, a bold lead-in)
 *
 * The populations overlap from 1.09 to 1.33 (headings at 1.09, paragraphs at 1.17 and 1.33), so no value separates
 * them. T over the 7 documents, false headings (table cells and cover lines left out) / headings found out of 156:
 *   1.05  5 / 108    1.10  5 / 101    1.20  2 / 95
 * 1.05 would find eight headings at 1.09 ("Endpoint", "Description") and six bold ones at 1.17, for three more false
 * ones, and it contradicts a fixture whose 1.09 gap was written to stay a paragraph. 1.20 is kept: fewest false
 * headings.
 *
 * Limit: it rests on seven documents from one producer, a threshold and not a state-of-the-art measure.
 *
 * LOWERED TO 1.15 (15/12/2026), measured against the page and not the .docx (owner, 14/12: « bold and big in the PDF
 * staying bold and big in Confluence is enough »; a line clearly bigger than the body must not come out as body). On
 * the 20 PDFs of `fixtures/docx-heading-reel/`, the lines between 1.08 and 1.2 times the document's body:
 *
 *   ratio  Word ladder   lines  what they are on the page
 *   1.167  14 over 12    345    sub-headings (07-gba « Limitations », « System Design »; 01, 14 « 1.1.3 … »;
 *                               12-orn « Key Words »), chart labels; a few cover lines (« October 2024 »)
 *   1.182  13 over 11    160    sub-headings (06-sshrc « New in 2023-24 », « Competition observations »), chart labels
 *   1.143  16 over 14      7    09-terms « Check Point (CP) 1 … »
 *   1.083 to 1.111              running prose and table text as often as sub-headings (03, 04, 10, 11, 23, 25)
 *
 * 1.15 sits between 1.143 and 1.167. Moving from 1.2 to 1.15 turned 285 paragraphs into headings on 11 of the 20
 * documents, no word lost or invented, nothing changed on the 34 PDFs of `fixtures/pdf/`; seen against the page: section
 * titles, FAQ questions, table names, and two cover blocks (15-guide, 16-rapport, grey lines under the title). A size
 * that is the body of a page stays no heading (`./page-scale.ts`): 02-policing's appendix, set in 14 over a 12 body.
 * Cost accepted (the biased side, visible): a cover line at 1.17 becomes a heading, bold and big as it is in the PDF.
 * Still a starting value to calibrate: the 1.143 population is too small to place it.
 */
export const DEFAULT_HEADING_SIZE_RATIO = 1.15;

/** The storage format has six levels: deeper sizes stack on the last one. */
export const MAX_LEVEL = 6;

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

/** The body size: the one carrying the most characters; on a tie the SMALLEST (the body is smaller than the headings). */
export function findBodySize(charactersBySize: ReadonlyMap<number, number>): number | undefined {
  return findMode(
    new Map([...charactersBySize].filter(([size, characterCount]) => size > 0 && characterCount > 0)),
    "smallest",
  );
}

export interface SizeFacts {
  pageCount: number;
  /** Letters and digits per size. */
  lettersBySize: ReadonlyMap<number, number>;
  /** 0-based page indexes each size is used on. */
  pagesBySize: ReadonlyMap<number, ReadonlySet<number>>;
}

/**
 * A document's size classes: its BODY sizes, and the heading level of every size at least `ratio` times the body. The
 * body half serves the figure-label test and the body text area, which must know what running text looks like in
 * THIS document without deriving it again.
 *
 * THE BODY SIZE is the dominant one (`findBodySize`). The body SET is the band around it, sizes from body / ratio up to
 * (excluding) body x ratio. A size under the band is a caption or a footer, never a heading.
 *
 * THE LEVEL is the rank of the size among the distinct heading sizes, largest first, capped at MAX_LEVEL. Ranks are
 * not cut by ratios: two heading sizes one point apart are two levels, as in a Word style ladder.
 *
 * COVER. In a document of 2 pages or more, the heading sizes used ONLY on page 1 and LARGER than every heading size
 * used later are cover sizes, all level 1; if no heading size is used after page 1, every page-1-only heading size is
 * one. The other heading sizes rank from 1, largest first. Why: on real Word exports the cover is a Title-style
 * paragraph, and a reader of the declared structure puts Title and Heading 1 at the same level. A one-page document
 * has no cover.
 *
 * SYMBOL SIZES. A heading size whose characters hold no letter and no digit takes no rank (its lines stay paragraphs).
 * Applied before the cover rule.
 *
 * `body` is empty only when the document has no sizes at all.
 */
export function classifySizes(
  charsBySize: ReadonlyMap<number, number>,
  ratio: number = DEFAULT_HEADING_SIZE_RATIO,
  facts?: SizeFacts,
): { body: ReadonlySet<number>; bodySize: number | undefined; levels: Map<number, HeadingLevel> } {
  const sizes = [...charsBySize.entries()]
    .filter(([size, characterCount]) => size > 0 && characterCount > 0)
    .sort((a, b) => a[0] - b[0]);
  if (sizes.length === 0) return { body: new Set(), bodySize: undefined, levels: new Map() };

  const bodySize = findBodySize(charsBySize)!;

  const body = new Set(
    sizes.map(([size]) => size).filter((size) => size >= bodySize / ratio && size < bodySize * ratio),
  );
  let headingSizes = sizes
    .map(([size]) => size)
    .filter((size) => size >= bodySize * ratio)
    .sort((a, b) => b - a);

  const levels = new Map<number, HeadingLevel>();
  if (facts === undefined) {
    headingSizes.forEach((size, index) => levels.set(size, Math.min(index + 1, MAX_LEVEL) as HeadingLevel));
    return { body, bodySize, levels };
  }

  headingSizes = headingSizes.filter((size) => (facts.lettersBySize.get(size) ?? 1) > 0);
  const isOnFirstPageOnly = (size: number): boolean => {
    const pages = facts.pagesBySize.get(size);
    return pages !== undefined && pages.size > 0 && [...pages].every((page) => page === 0);
  };
  const isUsedAfterFirstPage = (size: number): boolean =>
    [...(facts.pagesBySize.get(size) ?? [])].some((page) => page > 0);
  const largestLaterSize = Math.max(-Infinity, ...headingSizes.filter(isUsedAfterFirstPage));
  const isCover = (size: number): boolean => facts.pageCount >= 2 && isOnFirstPageOnly(size) && size > largestLaterSize;

  const sectionSizes = headingSizes.filter((size) => !isCover(size));
  for (const size of headingSizes) if (isCover(size)) levels.set(size, 1);
  sectionSizes.forEach((size, index) => levels.set(size, Math.min(index + 1, MAX_LEVEL) as HeadingLevel));
  return { body, bodySize, levels };
}
