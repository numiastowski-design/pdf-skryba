/** THE LINE PITCH A PAIR OF LINES IS JUDGED AGAINST (`./pdf-line-breaks.ts#isWideForItsPitch`): the segment's median gap,
 *  or the gap of a neighbouring pair when it is tighter.
 *  Decides: which pitch. NOT here: the ratio that makes a gap wide for it (`./pdf-line-breaks.ts`).
 *
 *  WHY (17/12/2026): the median gap of a segment is its line pitch only when most of its gaps are line gaps. A segment of
 *  short paragraphs has as many paragraph gaps as line gaps, or more: 07-moj p25, paragraphs of two lines 25.8 pt apart,
 *  lines 14.5 pt apart, median 25.7, so « …www.gov.uk/government/publications » glued « Any enquiries… » (2.14 sizes,
 *  under the absolute 2.2, and the next word did not fit); 18-Composition p1, a page whose short lines and tables pull
 *  the median to 18.7 pt where its justified block is set at 15.0, glued two paragraphs 22.5 pt apart.
 *  The pair's own neighbours say the pitch: the gap above the upper line, and the gap below the lower one. One of them is
 *  taken when it is tighter than the median, between lines of the pair's size, and at least one size apart (two lines
 *  closer than their size overlap: a raised call, a drop cap, not a line pitch). The ratios of `isWideForItsPitch` are
 *  unchanged, and so is its exception for a sentence going on in lowercase.
 *  Written limit (17/12/2026): a paragraph set 20 pt under one-line bullets 18 pt apart (sample_8876 p1, « Complete the
 *  questions… » glued to the third bullet) is 1.11 pitches below them, no wider than a space after a paragraph; its
 *  bullets are typed in the text, with no hanging indent that a wrap would keep. Nothing measured tells it from a wrap. */
import type { Line } from "../model";

/** The gap between two lines of `size`, or undefined when either is missing or of another size, or when the gap is
 *  under one size. */
const lineGap = (upper: Line | undefined, lower: Line | undefined, size: number): number | undefined => {
  if (upper === undefined || lower === undefined || upper.fontSize !== size || lower.fontSize !== size)
    return undefined;
  const gap = upper.y - lower.y;
  return gap >= size ? gap : undefined;
};

/** The pitch the pair `lines[index - 1]` → `lines[index]` is judged against (`lines`: the segment, in reading order);
 *  the median when it is unknown (0), as before. */
export const linePitchAround = (lines: readonly Line[], index: number, medianGap: number): number => {
  const line = lines[index];
  if (medianGap <= 0 || line === undefined) return medianGap;
  const neighbours = [
    lineGap(lines[index - 2], lines[index - 1], line.fontSize),
    lineGap(line, lines[index + 1], line.fontSize),
  ].filter((gap): gap is number => gap !== undefined);
  return Math.min(medianGap, ...neighbours);
};
