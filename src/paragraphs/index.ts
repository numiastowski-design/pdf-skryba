/** The paragraph module, its ONE entry (10/12/2026): which lines of a segment form one paragraph, and the line-break
 *  questions it asks. Its thresholds are its own (`./rules.ts` and beside each file). Held by
 *  `../module-boundaries.test.ts`. */
export {
  createCentredContainerReader,
  createFirstWordWidthReader,
  hangsFromMarker,
  isCentredPair,
  isDeliberateBreak,
  startsNewItem,
  valueColumnStarts,
  type ContainerBox,
} from "./pdf-line-breaks";
export { bodyTextAreaOf } from "./body-text-area";
export { paragraphsFromLines, paragraphsFromSegment } from "./pdf-paragraphs";
export { asidePictureReader } from "./pdf-aside-limits";
export { createAlignmentContainerReader } from "./alignment-container";
export { withoutAlignmentInTablesAndLists } from "./alignment-scope";
export { pictureAlignment } from "./picture-alignment";
export { withShortLeaders } from "./pdf-leader-dots";
