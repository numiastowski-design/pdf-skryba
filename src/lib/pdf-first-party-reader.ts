/**
 * The first-party entry that loads the reader: what the publisher's application, its measuring tools and its tests take
 * from the package when the name comes with the reader itself. It is not a promise to third parties; a name here may
 * change or leave without notice.
 *
 * These tools measure the reader one step before the published door: the pages as the reader lays them out before
 * they become tabs (`extractPdfPages`), the tabs themselves, the raw text the conservation check compares against, the
 * object layer a declared structure is read from, and the reader's own refusals and bounds.
 * `detectLanguageFromSample` belongs to doc-ir and is handed on here because doc-ir has no first-party entry that may
 * load its language profiles.
 * Every name is re-exported from the module that owns it; this file holds no logic.
 */

export { detectLanguageFromSample } from "doc-ir/internal";
export { extractPdf as extractPdfPages } from "../extractor/pdf";
export { MAX_EMBEDDED_IMAGE_PIXELS, openEmbeddedImages } from "../extractor/pdf-embedded-images";
export { PRODUCER_MAX_CHARS } from "../extractor/pdf-facts";
export { separatorBefore } from "../extractor/pdf-lines";
export { openPdfObjects } from "../extractor/pdf-objects/document";
export { PdfObjectsRefusal } from "../extractor/pdf-objects/refusal";
export { pdfPageTabs } from "../extractor/pdf-page-tabs";
export { readPdfSource } from "../extractor/pdf-source";
export { detectPdfTableGrids, walkPage } from "../extractor/pdf-table-detector";
export { DEFAULT_HEADING_SIZE_RATIO } from "../layout/heading-sizes";
