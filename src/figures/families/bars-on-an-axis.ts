/** FAMILY « BARS ON AN AXIS »: a bar chart's series painted in ONE fill, its bars plain rectangles standing on one axis,
 *  of unequal lengths, apart from one another, none holding a word. A bar laid down is as low as a shaded cell (6.9 pt
 *  for a text of 9 pt on 18-vie-privee p7), so the height rule of `../figure-frames.ts#holdsChartInk` missed the chart,
 *  and its year labels, inside the « table » our detector reads in the gridlines, refused it (owner's review of
 *  16/12/2026: the « LPRP » chart lost, its labels loose paragraphs).
 *  What it must not take: a row of shaded cells in one fill (cells side by side, all as high: no length spread); shaded
 *  rows of a table (all as long); shaded cells holding words.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { BarFamily } from "./index";

/** Starting values to calibrate, measured on 16/12/2026. Three bars at least (18-vie-privee p7: 7); feet on one axis within
 *  0.5 pt (p7: 0.00); lengths unequal by more than 0.5 pt (p7: 110.6 to 331.9 pt, spread 221.3; shaded rows of a table:
 *  0.00). */
const MIN_BARS = 3;
const MAX_FOOT_SPREAD_PT = 0.5;
const MIN_LENGTH_SPREAD_PT = 0.5;

export const BARS_ON_AN_AXIS: BarFamily = {
  name: "bars on an axis",
  applies: (facts) =>
    facts.pieces >= MIN_BARS &&
    facts.rectangles === facts.pieces &&
    facts.piecesHoldingText === 0 &&
    [facts.laidDown, facts.standing].some(
      (axis) => axis.apart && axis.footSpread <= MAX_FOOT_SPREAD_PT && axis.lengthSpread > MIN_LENGTH_SPREAD_PT,
    ),
  specimens: [
    {
      file: "docx-heading-reel/18-rapport-annuel-vie-privee-2021-2022-Word.pdf",
      page: 7,
      alt: "LPRP",
      gone: "0 1 2 3 4 5 6 7",
      date: "2026-12-16",
      why: "a bar chart laid down, its bars as low as shaded cells: the chart lost, its labels loose paragraphs",
    },
  ],
};
