/** The paragraph module, its ONE entry (10/12/2026): which lines of a segment form one paragraph, and the line-break
 *  questions it asks. Its thresholds are its own (`./rules.ts` and beside each file). Held by
 *  `../module-boundaries.test.ts`. */
export {
  continuesCentredLine,
  createCentredContainerReader,
  createFirstWordWidthReader,
  hangsFromMarker,
  isCentredPair,
  isDeliberateBreak,
  startsNewItem,
  valueColumnStarts,
  type ContainerBox,
} from "./pdf-line-breaks";
// `PARAGRAPH_BREAK_GAP_RATIO` is handed to tests only: the guard refuses it to any production file.
export {
  asidePictureReader,
  PARAGRAPH_BREAK_GAP_RATIO,
  paragraphsFromLines,
  paragraphsFromSegment,
} from "./pdf-paragraphs";
