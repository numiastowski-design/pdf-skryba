/** FAMILY « POINT MARKERS »: the small discs a line chart puts on its points, and on its legend's lines. Each one sits
 *  on a stroke, its centre on the line (06 p38: the two lower charts stayed loose text, their markers being curves).
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { CurveFamily } from "./index";

/** Starting values to calibrate. A marker is small and round: its side at most this (5.04 pt measured; bullets 3.75 pt
 *  stand 270 pt and more from a stroke), as wide as high, and centred on a stroke. */
const MAX_SIDE_PT = 8;
const MAX_OFF_SQUARE_PT = 0.5;
const MAX_FROM_STROKE_PT = 1;

export const POINT_MARKERS: CurveFamily = {
  name: "point markers",
  applies: (facts) =>
    facts.largestSide <= MAX_SIDE_PT &&
    facts.offSquare <= MAX_OFF_SQUARE_PT &&
    facts.farthestFromStroke <= MAX_FROM_STROKE_PT,
  specimens: [
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 38,
      alt: "2023-24 Eligible applications Awards",
      gone: "700",
      date: "2026-12-14",
      why: "two line charts with disc markers stayed loose text (design of 14/12/2026)",
    },
  ],
};
