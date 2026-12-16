/** The image-anchoring module, its ONE entry (10/12/2026): where the large images of a page stand in its reading order
 *  (`./tagged-images.ts`), the order of a page's tables, images and prose (`./pdf-region-order.ts`), the cell an image of
 *  a declared column zone goes to (`./pdf-zone-images.ts`), and the frontier rule the three reading orders share
 *  (`./image-frontier.ts`, one rule so that they cannot drift apart). No rule is shared between its files: each stays
 *  beside its code. `./rules.ts` holds the two page verdicts the table detector's walk applies for the images (scan
 *  page, inline or block), handed out to the page assembly (`extractor/pdf-open.ts#PAGE_SIGNAL_RULES`). Held by `../module-boundaries.test.ts`.
 *  `./cover-crop.ts` cuts a cover's plain band under its title, by the families of `./families/`.
 *  NOT here: what the bands of a page become (`page-plan/pdf-image-anchors.ts`). */
export { coverCrop, coverTextsOf } from "./cover-crop";
export { computeImageFrontier } from "./image-frontier";
export { createEncodeBudget, encodeWindow, type EncodeBudget, type PictureCrop } from "./pdf-image-window";
export {
  createImageSignals,
  isOcrLayerPage,
  sortBarePageImages,
  sortTextPageImages,
  type BlockImage,
  type ImageSignals,
  type InlineImage,
  type PageScanMeasures,
  type PlacedImage,
} from "./pdf-page-images";
export { groupVisualLines, interleaveRegions } from "./pdf-region-order";
export { addPictureCells, cellOfImage, cellOfLines, imageSpan, isSameCell, pictureRows } from "./pdf-zone-images";
export {
  chunksBreakDeclaredOrder,
  computeLineRanks,
  createImageRegion,
  interleaveImages,
  measureExtent,
  placeImages,
  readTaggedPage,
} from "./tagged-images";
