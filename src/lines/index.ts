/** The page-lines module, its ONE entry (11/12/2026): which items form one visual line of the page and what that line
 *  measures, with the page flow's reseating of superscripts and list markers, the drop caps lifted to their line, and the
 *  word gap that joins two runs (`./pdf-lines.ts`); the lines of turned runs (`./pdf-rotated-lines.ts`). Its thresholds
 *  stay beside their code; the drop-cap rule's two values leave it on purpose, read by the page plan so that the rule
 *  lives in ONE place (`givenConstants`). Held by `../module-boundaries.test.ts`. Called by: `paragraphs/`, `reading/`,
 *  `page-plan/`, and the page assembly in `extractor/`. */
export {
  groupItemsIntoLines,
  inkOfLine,
  isDropCap,
  isOverhungBy,
  linesFromGroups,
  linesFromItems,
  MAX_DROP_CAP_CANDIDATES,
  MIN_DROP_CAP_RATIO,
  separatorBefore,
  type LineInk,
} from "./pdf-lines";
export { gatherRotatedLines } from "./pdf-rotated-lines";
