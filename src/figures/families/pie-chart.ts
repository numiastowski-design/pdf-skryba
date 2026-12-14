/** FAMILY « PIE CHART »: the slices of a pie, together a whole turn of one circle (06 p82: the pie stayed loose text,
 *  its slices being curves). A donut's ring slices and an exploded pie's pulled slices too (owner, 14/12/2026: no
 *  limit left; no fixture holds one, `./families.test.ts` builds them).
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { CurveFamily } from "./index";

/** Starting values to calibrate (`./pie-facts.ts`). Two slices at least; each slice's points on its circle within
 *  1 pt (06: 0.0x pt); all slices of one radius, and one inner radius (0 for sectors, a donut's hole otherwise), within
 *  1 pt; together a whole turn within 2 %; their centres at most 40 % of the radius apart (an exploded pie pulls its
 *  slices off by 5 to 20 % of the radius each way); a 0 % sliver inside the pie. The watermark's letters, the bullets
 *  and the rounded boxes fit no circle that closes a turn. */
const MIN_SLICES = 2;
const MAX_ARC_RESIDUAL_PT = 1;
const MAX_RADIUS_SPREAD_PT = 1;
const MAX_TURN_GAP = 0.02;
const MAX_EXPLOSION_SHARE = 0.4;

export const PIE_CHART: CurveFamily = {
  name: "pie chart",
  applies: (facts) =>
    facts.slices >= MIN_SLICES &&
    facts.arcResidual <= MAX_ARC_RESIDUAL_PT &&
    facts.radiusSpread <= MAX_RADIUS_SPREAD_PT &&
    facts.innerSpread <= MAX_RADIUS_SPREAD_PT &&
    Math.abs(facts.turn - 1) <= MAX_TURN_GAP &&
    facts.explosionShare <= MAX_EXPLOSION_SHARE &&
    facts.sliverReach <= MAX_ARC_RESIDUAL_PT,
  specimens: [
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 82,
      alt: "18% Yes No (please explain) 82%",
      gone: "18%",
      date: "2026-12-14",
      why: "a pie of two slices stayed loose text, the page number among its labels (design of 14/12/2026)",
    },
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 9,
      alt: "MAIN DISCIPLINES SOCIAL SCIENCES 28,1%",
      gone: "66,3%",
      date: "2026-12-14",
      why: "a donut of four ring slices stayed loose text: no slice touches the centre (the first family's condition)",
    },
  ],
};
