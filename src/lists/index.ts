/** The list module, its ONE entry (10/12/2026): reading a line's marker, finding the runs of items and their indents,
 *  the markers a document repeats (`./induced-markers.ts`, kept as a model, never deleted), the bullets drawn as paths,
 *  and the reseating of a marker set off its line. Its thresholds are its own (`./rules.ts` and beside each file).
 *  Held by `../module-boundaries.test.ts`. */
export { induceMarkers, readLeadingMarkerToken } from "./induced-markers";
export { isItemDash, readDashItem } from "./dashed-items";
export { findItemMarker } from "./item-marker";
export {
  findBulletRuns,
  isLetterMarker,
  isSimpleRunMarker,
  opensOnTabbedBullet,
  outdentsUnderTabbedItem,
  readBlockLayout,
  standsBetweenTabbedBulletAndText,
} from "./bullet-runs";
export {
  collectOrderedPieces,
  findItemTextLeft,
  findListRuns,
  quantiseIndent,
  readMarker,
  type ListCandidate,
  type Marker,
} from "./list";
export { reseatListMarkers, reseatPageListMarkers, type MarkerReseatRules } from "./list-marker-reseat";
export { drawnBulletCandidates, drawnBulletReader, type DrawnBulletLine } from "./pdf-drawn-bullets";
export { findTypedMarkerRuns, readTypedLead } from "./typed-marker-run";
