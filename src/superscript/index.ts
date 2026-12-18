/** The superscript module, its ONE entry (10/12/2026: everything its own): raised and lowered runs hung back on
 *  their line, and the raised call marked in a line. Its thresholds are its own (`./rules.ts`); nothing outside reads them.
 *  Held by `../module-boundaries.test.ts`. */
export { isRaisedCall, type CallReading } from "./raised-call";
export { isLoweredIndex } from "./lowered";
export { withRaisedRunsOnTheirLine } from "./text-source";
export { reseatPageSuperscripts, reseatSuperscripts, type ReseatRules, type SuperscriptReading } from "./reseat";
