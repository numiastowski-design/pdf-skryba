/** The heading module, its ONE entry (10/12/2026): the document's size classes, the scale of each page, and whether
 *  lines form one heading block. Its thresholds are its own (`./rules.ts` and beside each file). Held by
 *  `../module-boundaries.test.ts`. */
// `DEFAULT_HEADING_SIZE_RATIO` is handed to the first-party entry only (`lib/pdf-first-party-reader.ts`: the
// application's bench reports the reader's own ratio); the guard refuses it to any other production file.
export { classifySizes, DEFAULT_HEADING_SIZE_RATIO, findBodySize, type HeadingLevel } from "./heading-sizes";
export { letterCount, pageBodySizesOf, scaleOfPage, type DocumentSizes, type PageScale } from "./page-scale";
export { decideDocumentHeadings } from "./document-headings";
export { formsHeadingBlock } from "./pdf-heading-blocks";
