/** The page-lines module, its ONE entry (11/12/2026): which items form one visual line of the page and what that line
 *  measures, with the page flow's reseating of superscripts and list markers, the drop caps lifted to their line, and the
 *  word gap that joins two runs (`./pdf-lines.ts`); a stacked fraction written in its line (`./stacked-fractions.ts`); the lines of turned runs (`./pdf-rotated-lines.ts`); the run rules
 *  and the ring of letters the decoder receives (`./rules.ts`, `./circular-text.ts`). Its thresholds
 *  stay beside their code; the drop-cap size rule leaves it as a function (`isCapSizeOver`), so that the
 *  rule lives in ONE place and no value crosses. Held by `../module-boundaries.test.ts`. Called by: `paragraphs/`, `reading/`,
 *  `page-plan/`, and the page assembly in `extractor/`. */
export {
  groupItemsIntoLines,
  inkOfLine,
  isCapSizeOver,
  isDropCap,
  isOverhungBy,
  linesFromGroups,
  linesFromItems,
  separatorBefore,
  type LineInk,
} from "./pdf-lines";
export { inlineStackedFractions } from "./stacked-fractions";
export { gatherRotatedLines } from "./pdf-rotated-lines";
// The page reading's line decisions, handed to the decoder as data by the page assembly (`extractor/pdf-read.ts`):
// where a run of glyphs closes and gets a space, and a ring of letters read as one line (seal of 11/12/2026).
export { joinCircularText } from "./circular-text";
export { PAGE_RUN_RULES } from "./rules";
