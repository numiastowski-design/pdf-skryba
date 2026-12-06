/** A BULLET THE DOCUMENT PAINTS instead of writing it: a small round dot filled just before a line's first word, at the
 *  height of its letters. It is not in the text layer (no reader extracts it, pdftotext included), so the list rules,
 *  which read a marker in the text, never see it.
 *  Decides ONE thing: that such a line OPENS a new paragraph (`pdf-paragraphs.ts#junctionOf`), so that two items of a
 *  narrow column are never joined as one wrapped sentence (decision of 06/12/2026, the Canva welcome booklet p5: « elle
 *  sert juste au passage à la ligne »). It makes no list, removes nothing, publishes no picture.
 *  NOT here: the visible marks themselves (`pdf-visible-marks.ts`), the bitmap markers of a legend
 *  (`pdf-page-markers.ts`).
 *  Measured on the booklet: five dots of 3.75 × 3.75 pt, 8.25 pt before an 11 pt text, centres 3.4 pt above the
 *  baselines; the continuation lines have none. The letters of a logo drawn as paths (4.8 × 6.6 pt) are not round.
 *  PURE: no I/O, no clock, no randomness. */

import type { Line } from "./pdf-model";
import type { VisibleMark } from "./pdf-visible-marks";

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

/** The small, round fills of a page: the only marks that can be a drawn bullet, kept once per page. */
export const drawnBulletCandidates = (marks: readonly VisibleMark[]): VisibleMark[] =>
  marks.filter((mark) => {
    if (mark.kind !== "fill") return false;
    const width = mark.xMax - mark.xMin;
    const height = mark.yMax - mark.yMin;
    return width > 0 && height > 0 && Math.abs(width - height) <= MAX_SIDE_DIFFERENCE * Math.max(width, height);
  });

/** Whether a dot of the page's `marks` stands just before a line's first word, at its letters' height, sized to its
 *  text. The candidates are sorted out once, when the reader is made, not once per line. */
export const drawnBulletReader = (marks: readonly VisibleMark[]): ((line: Line) => boolean) => {
  const candidates = drawnBulletCandidates(marks);
  return (line) => {
    const size = line.fontSize;
    if (candidates.length === 0 || !(size > 0)) return false;
    return candidates.some((dot) => {
      const side = Math.max(dot.xMax - dot.xMin, dot.yMax - dot.yMin);
      const centre = (dot.yMin + dot.yMax) / 2;
      return (
        side >= MIN_SIDE_RATIO * size &&
        side <= MAX_SIDE_RATIO * size &&
        dot.xMax <= line.left &&
        line.left - dot.xMax <= MAX_GAP_TO_TEXT * size &&
        centre >= line.y &&
        centre <= line.y + MAX_CENTRE_RISE * size
      );
    });
  };
};
