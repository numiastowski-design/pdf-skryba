/** FAMILY « PARAGRAPH NARROWER THAN ITS SEGMENT »: the segment's right margin is its widest line's right edge
 *  (`../pdf-paragraphs.ts#measureSegment`, a written limit there), and a paragraph set narrower than that line was cut at
 *  every line its next word would have fitted in against the wider margin (55-PA, review of 17/12/2026: p3 « …submit an »
 *  / « Annual Report to Parliament… », p21 « …email account. » / « Through the use… », p22 « …to the ATIP » /
 *  « Director on a bi-weekly basis. », p34 « Section 1: … and the Privacy » / « Act »). On p3 the first paragraph ends its
 *  lines at 537.9, 530.7, 526.6 and 509.7, the last one at 575.2 sets the margin: « the » (15.3 pt) had 37 pt of room.
 *  The app's later repair rejoins a sentence that goes on in lowercase, so what was left visible was a cut before every
 *  capital.
 *
 *  THE PARAGRAPH'S OWN MEASURE: the lines around the pair at one left, one size and one pitch (`sameMeasureRun`, the
 *  lines a word processor sets as one paragraph), and the widest of them OTHER THAN THE LINE ASKED ABOUT: a line is never
 *  its own measure. Two readings must agree:
 *   - the line FILLS its width (`../pdf-line-breaks.ts#fillsItsWidth`, half of it up to the margin), and so do
 *     `MIN_FILLING_LINES` lines of the run other than the pair: lines a layout engine wrapped, never a stack of short
 *     lines. One is not enough: the widest line of a short stack is then the measure, set short of the real one, and
 *     every line under a long one looks wrapped (review of 17/12/2026: an address « …Corporate Services Sector » /
 *     « Treasury Board… », 08-tbs p5; « Région de l’Ontario … » / « Région des Prairies … », 19-pmogo p7; « Lignes
 *     courtes successives », 18-Composition p1; a chart legend « 98.4% Postsecondary » / « ˂ 1% Industry », 06-sshrcs
 *     p8; each with one long line in its run besides the pair, and a line opening on a capital or a figure). A line
 *     opening on a small letter goes on a sentence, and one long line besides the pair is then enough (55-PA p22: « …in
 *     order » / « to manage… », the paragraph's four lines, two long). Starting value to calibrate: the stacks have 1,
 *     the paragraphs of 55-PA p3, p21 and p22 cut before a capital 2 or more. A run of the pair alone is read only when its second line is ONE word and the first does not end a
 *     sentence: the last word of a heading or a paragraph (p34 « Act », 16-rapport p7 « PA »); a line of words there
 *     opens the next paragraph as often (« Key changes … cycle » / « New funding opportunities: », 06-sshrcs p6); two
 *     long lines alone (a chart's legend, « Open Requests that are Beyond… » then « …Within… », 55-PA p19) have no
 *     measure to read;
 *   - the line opens on a word, not on a symbol, and the pair does not both open on a figure (an item's marker, a note's asterisks: « ⮚ Délibération … »,
 *     49-GrandSoissons p12) nor on a clause number (« 2. Key Messages », 03-toolkit p6; « 4.12 The Authority may: »,
 *     10-lpc p16);
 *   - against that measure, the next word would NOT have fitted (`isDeliberateBreak`, its spare unchanged).
 *  Neither line holds a gap of `ROW_GAP_SIZES` body sizes or more: such a line is a flattened row (« Obtained in
 *  Confidence <gap> 799 », 55-PA p17), not prose. Starting value to calibrate, between the two populations of 55-PA
 *  (17/12/2026): word spaces and the tabs after a list marker 0.20 to 1.25 sizes, the rows of flattened tables 2.05 to
 *  19.2.
 *  The pitch is « the same » within the coordinate noise (`SAME_LINE_PT`). A measure at or past the margin changes
 *  nothing: the general rule already asked that question.
 *  Written limit (17/12/2026): a line that ends its paragraph while filling its paragraph's measure, followed AT THE SAME
 *  PITCH by the next paragraph, is joined to it; a paragraph set apart by its space alone is not concerned (the run stops
 *  at the wider gap).
 *  Written limits (17/12/2026), left cut: 55-PA p14 « …for personal information, an approximate » / « 4% decrease from
 *  the previous year. », the room before the paragraph's own measure larger than « 4% » plus the spare, and the line
 *  opening on a figure; signed_verified p1 « …top-level card AND » / « every signature … verified.) », the paragraph's
 *  measure IS the segment's margin (nothing narrower to read), and « …opens about:certificate. » / « No
 *  sub-signatures. » glued the other way, a sentence ending at the margin. No word is lost in either.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { Line } from "../../model";
import { endsSentence } from "../../sentences";
import { fillsItsWidth, isDeliberateBreak } from "../pdf-line-breaks";
import { SAME_LINE_PT } from "../rules";
import type { BreakFamily } from "./index";

/** The lines of `segment` around the pair ending at `index` set at the pair's left, size and pitch. */
export const sameMeasureRun = (segment: readonly Line[], index: number): readonly Line[] => {
  const previous = segment[index - 1];
  const line = segment[index];
  if (previous === undefined || line === undefined) return [];
  const pitch = previous.y - line.y;
  const continues = (upper: Line, lower: Line): boolean =>
    Math.abs(upper.left - previous.left) <= SAME_LINE_PT &&
    Math.abs(lower.left - previous.left) <= SAME_LINE_PT &&
    upper.fontSize === lower.fontSize &&
    Math.abs(upper.y - lower.y - pitch) <= SAME_LINE_PT;
  let first = index - 1;
  while (first > 0 && continues(segment[first - 1]!, segment[first]!)) first -= 1;
  let last = index;
  while (last + 1 < segment.length && continues(segment[last]!, segment[last + 1]!)) last += 1;
  return segment.slice(first, last + 1);
};

const ROW_GAP_SIZES = 1.5;
const MIN_FILLING_LINES = 2;
/** A line that goes on a sentence: its first letter is a small one. */
const OPENS_LOWERCASE = /^\s*[«“"‘(]?\s*\p{Ll}/u;
/** A line that opens on a word: a letter or a figure, after an opening quote or bracket. A symbol opens an item or a
 *  note (« ⮚ », « □ », « ˂ 1% », « ** »). */
const OPENS_ON_A_WORD = /^\s*[«“"‘(]?\s*[\p{L}\p{N}]/u;
/** A line opening on a figure: two in a row are a list of figures (« 39% Associate Professor » / « 28.6% Full
 *  Professor », 06-sshrcs p8), not a wrapped sentence. */
const OPENS_ON_A_FIGURE = /^\s*[<˂≤≥>~]?\s*\d/u;
/** A clause or section number opening the line: « 2. », « 4.12 ». */
const OPENS_ON_SECTION_NUMBER = /^\s*\d{1,3}(?:\.\d{1,3})*\.\s|^\s*\d{1,3}(?:\.\d{1,3})+\s/u;

/** The right edge the pair's paragraph is set against, or `undefined` when its run gives none (see the module doc). */
const measureOf = (previous: Line, line: Line, run: readonly Line[], marginRight: number): number | undefined => {
  const others = run.filter((member) => member !== previous && member !== line);
  const filling = others.filter((member) => fillsItsWidth(member, marginRight)).length;
  if (filling >= (OPENS_LOWERCASE.test(line.text) ? 1 : MIN_FILLING_LINES))
    return others.reduce((widest, member) => Math.max(widest, member.right), line.right);
  return others.length === 0 && !/\s/u.test(line.text.trim()) && !endsSentence(previous.text) ? line.right : undefined;
};

export const PARAGRAPH_NARROWER_THAN_ITS_SEGMENT: BreakFamily = {
  name: "paragraph narrower than its segment",
  breaks: false,
  applies: ({ previous, line, marginRight, segment, index }) => {
    if (segment === undefined || index === undefined || segment[index] !== line) return false;
    if (!OPENS_ON_A_WORD.test(line.text) || OPENS_ON_SECTION_NUMBER.test(line.text)) return false;
    if (OPENS_ON_A_FIGURE.test(previous.text) && OPENS_ON_A_FIGURE.test(line.text)) return false;
    if (Math.abs(previous.left - line.left) > SAME_LINE_PT || previous.fontSize !== line.fontSize) return false;
    if (!fillsItsWidth(previous, marginRight) || [previous, line].some((member) => member.maxInnerGap >= ROW_GAP_SIZES))
      return false;
    const measure = measureOf(previous, line, sameMeasureRun(segment, index), marginRight);
    return measure !== undefined && measure < marginRight && !isDeliberateBreak(previous, line, measure);
  },
  specimens: [
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 3,
      blocks: [/^Section 72 of the PA requires .*Correctional Service of Canada \(CSC\)\.$/u],
      date: "2026-12-17",
      why: "review of 17/12: a paragraph set narrower than the page's widest one, cut in three before « Annual Report »",
    },
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 22,
      blocks: [/^The ATIP Division runs reports .*Director on a bi-weekly basis\.$/u],
      date: "2026-12-17",
      why: "review of 17/12: the last line « Director on a bi-weekly basis. » published as a paragraph of its own",
    },
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 34,
      blocks: [/^Section 1: Capacity to Receive Requests .* and the Privacy Act$/u],
      date: "2026-12-17",
      why: "review of 17/12: the heading's last word « Act » published alone",
    },
  ],
};
