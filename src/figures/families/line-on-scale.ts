/** FAMILY « LINE ON A SCALE »: a line chart of a single segment (two points), drawn over its evenly spaced gridlines.
 *  The general rule wants two oblique strokes or two solids; 06 p63's left chart has one oblique line, so it stayed
 *  loose text beside its drawn neighbour (owner, 14/12/2026: « draw it too »). A table's rules are evenly spaced too, but
 *  text stands between them; a diagonal cell crosses one row only.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { InkFamily } from "./index";

/** Starting values to calibrate. Three gridlines at least (06 p63: eleven), their gaps equal within 0.5 pt (0.2 pt
 *  measured), no text inside the scale, the line on it. */
const MIN_GRIDLINES = 3;
const MAX_GAP_SPREAD_PT = 0.5;

export const LINE_ON_SCALE: InkFamily = {
  name: "line on a scale",
  applies: (facts) =>
    facts.obliques >= 1 &&
    facts.gridlines >= MIN_GRIDLINES &&
    facts.gridGapSpread <= MAX_GAP_SPREAD_PT &&
    facts.runsInsideGrid === 0 &&
    facts.obliquesOnGrid,
  specimens: [
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 63,
      alt: "Success Rate Trend",
      gone: "100%",
      date: "2026-12-14",
      why: "the left chart, one line over its scale, stayed loose text beside the drawn right chart",
    },
  ],
};
