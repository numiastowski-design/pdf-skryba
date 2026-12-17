/** TWO HEADING LINES OF ONE BLOCK ARE ONE HEADING (01/12/2026, the owner: lines of one block, « above all » the cover's
 *  edition number and its entry notice). A two-line heading set flush right or centred stood as two headings: its first
 *  line is short against a wide zone, which `paragraphs/pdf-line-breaks.ts#isDeliberateBreak` reads as an author's break, and a
 *  centred pair splits unless its container is found. Confluence then puts a heading's space between the two lines.
 *
 *  Two consecutive lines form one block when both are of a heading size, of one size and one weight (a line does not
 *  carry its font; size and weight stand for it), aligned on a common left edge, right edge or centre within the
 *  same-line tolerance, and no further apart than a paragraph allows (`maxGapRatio`, the caller's own ratio). No new
 *  threshold.
 *
 *  A NUMBERED HEADING HANGS ITS SECOND LINE (55-PA p20, review of 17/12/2026): « 4.10<tab>Disclosures Made Pursuant to
 *  Paragraph » then « 8(2)(e) of the Privacy Act », the second line at Word's hanging indent (93.6 pt), between the
 *  number (72.0) and the text after its tab (102.98): no edge is shared, and the heading came out as two. Two readings: the
 *  first line opens on a section number set as a run of its own (`Line.lead`, « 4.10 », « 1.6.3. »), and the second
 *  starts past that number's start and not past its text. A heading with no number keeps the three edges above.
 *
 *  THE BIAS, CHOSEN AND WRITTEN: two distinct headings of one size stacked one line apart on a common edge are read as
 *  one heading. Body text is never touched: it is not of a heading size.
 *  Called by: `paragraphs/pdf-paragraphs.ts#junctionOf`. */

import { SAME_LINE_PT } from "./rules";
import type { Line } from "../model";

const isBoldLine = (line: Line): boolean => line.runs.length > 0 && line.runs.every((run) => run.isBold);

const sameEdge = (a: number, b: number): boolean => Math.abs(a - b) <= SAME_LINE_PT;

/** A section number: « 4.10 », « 1.6.3. », « 15. ». */
const SECTION_NUMBER = /^\d{1,3}(?:\.\d{1,3})*\.?$/u;

/** `line` hangs under the text of the numbered heading `previous` (see the module doc). */
const hangsUnderNumber = (previous: Line, line: Line): boolean =>
  previous.lead !== undefined &&
  SECTION_NUMBER.test(previous.lead.text.trim()) &&
  line.left > previous.left + SAME_LINE_PT &&
  line.left <= previous.lead.nextLeft + SAME_LINE_PT;

/** Whether `line` continues the heading `previous` opened, as one block. */
export const formsHeadingBlock = (
  previous: Line,
  line: Line,
  isHeadingSize: (size: number) => boolean,
  maxGapRatio: number,
): boolean =>
  isHeadingSize(previous.fontSize) &&
  previous.fontSize === line.fontSize &&
  isBoldLine(previous) === isBoldLine(line) &&
  (previous.y - line.y) / line.fontSize <= maxGapRatio &&
  (sameEdge(previous.left, line.left) ||
    sameEdge(previous.right, line.right) ||
    sameEdge((previous.left + previous.right) / 2, (line.left + line.right) / 2) ||
    hangsUnderNumber(previous, line));
