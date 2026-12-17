/** A BULLET THE DOCUMENT PAINTS instead of writing it: a small round dot filled just before a line's first word, at the
 *  height of its letters. It is not in the text layer (no reader extracts it, pdftotext included), so the list rules,
 *  which read a marker in the text, never see it.
 *  Decides ONE thing: that such a line OPENS a new paragraph (`paragraphs/pdf-paragraphs.ts#junctionOf`), so that two items of a
 *  narrow column are never joined as one wrapped sentence (decision of 06/12/2026, the Canva welcome booklet p5: « elle
 *  sert juste au passage à la ligne »). It makes no list, removes nothing, publishes no picture.
 *  NOT here: the visible marks themselves (`pdf-visible-marks.ts`), the bitmap markers of a legend
 *  (`pdf-page-markers.ts`).
 *  Measured on the booklet: five dots of 3.75 × 3.75 pt, 8.25 pt before an 11 pt text, centres 3.4 pt above the
 *  baselines; the continuation lines have none. The letters of a logo drawn as paths (4.8 × 6.6 pt) are not round.
 *  PURE: no I/O, no clock, no randomness. */

import type { Line } from "../model";
import type { VisibleMark } from "../extractor/pdf-visible-marks";

/** Starting values to calibrate, against one size of body text. The booklet's dot is 0.34 of its body size, the 4.8 pt
 *  logo letters 0.44 by 0.6; a dot is at least a quarter of a size and at most half. The quarter, measured on the 80
 *  fixtures of 06/12/2026: the only other dots found before a line were 0.96 pt specks beside 7 pt table text
 *  (`11-pmogo` p22-24, 0.14 of a size), which split three wrapped sentences of a table at 1/8. */
const MIN_SIDE_RATIO = 1 / 4;
const MAX_SIDE_RATIO = 1 / 2;
/** Round or square: the two sides differ by at most this share of the larger. The booklet's dots: 0; the logo
 *  letters: 0.27. */
const MAX_SIDE_DIFFERENCE = 0.15;
/** The dot's centre between the baseline and this share of a size above it (the booklet: 0.31, in the x-height). */
const MAX_CENTRE_RISE = 0.6;
/** The most a dot stands before the line's first word, in body sizes (the booklet: 0.75). */
const MAX_GAP_TO_TEXT = 1;
/** Past this many round fills, a page has no drawn bullet: a crafted page would otherwise cost lines × marks (code
 *  review of 06/12/2026, up to 20 000 marks a page). The booklet has 5; a list with 1 000 painted bullets on one page is
 *  not a document. The model: `pdf-lines.ts#MAX_DROP_CAP_CANDIDATES`. */
export const MAX_BULLET_CANDIDATES = 1_000;

/** The small, round fills of a page: the only marks that can be a drawn bullet, kept once per page. */
export const drawnBulletCandidates = (marks: readonly VisibleMark[]): VisibleMark[] =>
  marks.filter((mark) => {
    if (mark.kind !== "fill") return false;
    const width = mark.xMax - mark.xMin;
    const height = mark.yMax - mark.yMin;
    return width > 0 && height > 0 && Math.abs(width - height) <= MAX_SIDE_DIFFERENCE * Math.max(width, height);
  });

const centreOf = (dot: VisibleMark): number => (dot.yMin + dot.yMax) / 2;

/** The index of the first dot whose centre is at least `y`, in dots sorted by centre. */
const firstAtOrAbove = (dots: readonly VisibleMark[], y: number): number => {
  let low = 0;
  let high = dots.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (centreOf(dots[middle]!) < y) low = middle + 1;
    else high = middle;
  }
  return low;
};

/** Whether a dot of the page's `marks` stands just before a line's first word, at its letters' height, sized to its
 *  text. The candidates are sorted out once, by the height of their centre, when the reader is made; a line only looks
 *  at the dots of its own height. */
/** What the reader asks of a line: its baseline, size and left edge (a table cell's line has no more, 17/12/2026). */
export type DrawnBulletLine = Pick<Line, "y" | "fontSize" | "left">;

export const drawnBulletReader = (marks: readonly VisibleMark[]): ((line: DrawnBulletLine) => boolean) => {
  const candidates = drawnBulletCandidates(marks).filter((dot) => Number.isFinite(centreOf(dot)));
  if (candidates.length === 0 || candidates.length > MAX_BULLET_CANDIDATES) return () => false;
  candidates.sort((a, b) => centreOf(a) - centreOf(b));
  return (line) => {
    const size = line.fontSize;
    if (!(size > 0)) return false;
    const highest = line.y + MAX_CENTRE_RISE * size;
    for (let i = firstAtOrAbove(candidates, line.y); i < candidates.length; i += 1) {
      const dot = candidates[i]!;
      if (centreOf(dot) > highest) return false;
      const side = Math.max(dot.xMax - dot.xMin, dot.yMax - dot.yMin);
      if (
        side >= MIN_SIDE_RATIO * size &&
        side <= MAX_SIDE_RATIO * size &&
        dot.xMax <= line.left &&
        line.left - dot.xMax <= MAX_GAP_TO_TEXT * size
      )
        return true;
    }
    return false;
  };
};
