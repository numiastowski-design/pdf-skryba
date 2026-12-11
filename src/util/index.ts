/** The rule-free helpers of the reader, its ONE entry (11/12/2026): extents of a list without spreading it, a window
 *  over a sorted list, the mode of a count. No threshold lives here (`../module-boundaries.test.ts`).
 *  NOT here: any decision of a family. */

export { computeMaximum, computeMinimum } from "./extent";
export { findMode, roundToStep } from "./mode";
export { firstIndexAtLeast, itemsBetween } from "./sorted-window";
