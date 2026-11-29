/**
 * The first-party entry of the package: what the publisher's application takes beyond the two published doors. It is
 * not a promise to third parties; a name here may change or leave without notice.
 *
 * Each name belongs to the PDF reader: the link schemes it keeps, the shapes of its conservation source, the table band
 * its page furniture rule reads, and `splitIntoChunks`. This entry must load no reader and no layout code.
 * The names renamed to the standard vocabulary in 0.11.0 keep their old name as a deprecated alias until 1.0.
 * Three repairs appear here although `./pdf-light.ts` publishes them too: that door also carries the paragraph repair,
 * which loads the list layout, and the application's reader-free code must not load layout code.
 * Every name is re-exported from the module that owns it; this file holds no logic.
 */

export { chunk, splitIntoChunks } from "./chunk";
export { PUBLISHED_LINK_SCHEME_PATTERN, PUBLISHED_SCHEME } from "./link-schemes";
export type { TableBand } from "../layout/page-furniture";
export { gluedWordEdits, isGluedRepairNoWorse, noWorse } from "../pipeline/glued-word-repair";
export { placeLostPassages } from "../pipeline/lost-text-repair";
export type { LostTextAbstention } from "../pipeline/lost-text-repair";
export type { PdfConservationSource, ReferenceCycle, ReferenceTextRun } from "../pipeline/pdf-conservation-source";
