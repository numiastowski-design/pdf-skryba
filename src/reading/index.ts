/** The reading-order module, its ONE entry (10/12/2026): reading a page in bands and zones (`./pdf-bands.ts`) and the
 *  order a tagged PDF declares (`./pdf-reading-order.ts`), corrected where the stream and the geometry agree against
 *  the tree (`./declared-order.ts`). Its
 *  thresholds are its own (`./rules.ts` and beside each file). Held by `../module-boundaries.test.ts`.
 *  NOT here: the page's single entry to its geometry (`page-plan/pdf-page-plan.ts`): it calls the columns at run time,
 *  and inside this module it would close a cycle between the two entries. Nor the column zones as a tree
 *  (`columns/pdf-zone-tree.ts`): the columns build it, this module reads it (`cutAt`). */
export {
  bandedSplit,
  readingBands,
  readingSegments,
  readingZones,
  type CutStep,
  type DeclaredZone,
  type ReadSegment,
  type RowForm,
  type RowPlace,
} from "./pdf-bands";
export { declaredRanks, segmentsInDeclaredOrder } from "./pdf-reading-order";
// The declared order hoisted against the tree, handed to the decoder as data by the page assembly
// (`extractor/pdf-read.ts`, seal of 11/12/2026).
export { hoistAgainstTree } from "./declared-order";
