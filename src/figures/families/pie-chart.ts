/** FAMILY « PIE CHART »: the slices of a pie, each one touching its centre, together a square (06 p82: the pie stayed
 *  loose text, its slices being curves).
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { CurveFamily } from "./index";

/** Starting values to calibrate. Two slices at least; the group as wide as high (0.00 measured, the diagram of 19-pmogo
 *  0.67); every slice reaching the group's centre (0.00 to 0.15 pt measured, the watermark 113 pt and more). */
const MIN_SLICES = 2;
const MAX_OFF_SQUARE_SHARE = 0.02;
const MAX_FROM_CENTRE_PT = 1;

export const PIE_CHART: CurveFamily = {
  name: "pie chart",
  applies: (facts) =>
    facts.fills >= MIN_SLICES &&
    facts.groupOffSquareShare <= MAX_OFF_SQUARE_SHARE &&
    facts.farthestFromCentre <= MAX_FROM_CENTRE_PT,
  specimens: [
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 82,
      alt: "18% Yes No (please explain) 82%",
      gone: "18%",
      date: "2026-12-14",
      why: "a pie of two slices stayed loose text, the page number among its labels (design of 14/12/2026)",
    },
  ],
};
