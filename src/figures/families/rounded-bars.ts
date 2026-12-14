/** FAMILY « ROUNDED BARS »: a bar chart whose bars have rounded corners, all as wide, all standing on one axis (or, laid
 *  down, all as high from one axis). dgf p2: thirty-three bars stayed loose text, their corners being curves (owner,
 *  14/12/2026: a family of its own).
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { CurveFamily } from "./index";

/** Starting values to calibrate. Two bars at least (dgf p2: 33 bars in two touch groups, 2 and 31, an empty month
 *  between them); every piece a rounded rectangle; widths (heights)
 *  and feet (left sides) equal within 0.5 pt (dgf p2: 0.00 and 0.00). Bullets in a column line up as well, but a disc
 *  is no rounded rectangle (`./rectangle-facts.ts`). */
const MIN_BARS = 2;
const MAX_SPREAD_PT = 0.5;

export const ROUNDED_BARS: CurveFamily = {
  name: "rounded bars",
  applies: (facts) =>
    facts.pieces >= MIN_BARS &&
    facts.roundedPieces === facts.pieces &&
    ((facts.widthSpread <= MAX_SPREAD_PT && facts.footSpread <= MAX_SPREAD_PT) ||
      (facts.heightSpread <= MAX_SPREAD_PT && facts.leftSpread <= MAX_SPREAD_PT)),
  specimens: [
    {
      file: "pdf/sauvages-revus/dgf-587c284cc386.pdf",
      page: 2,
      alt: "janv. 24 juil. 24 janv. 25 juil. 25 janv. 26 juil. 26",
      gone: "61*",
      date: "2026-12-14",
      why: "a histogram of rounded bars stayed loose text (design of 14/12/2026, « the next family »)",
    },
  ],
};
