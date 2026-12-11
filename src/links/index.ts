/** The links module, its ONE entry (11/12/2026): which glyphs each link annotation of a page covers, and the spans a
 *  paragraph's text is cut at (`./pdf-links.ts`). NOT here: reading the annotations from the PDF's objects
 *  (`extractor/pdf-links-ours.ts`, which `extractor/pdf-source.ts` calls). No `rules.ts`: its one threshold stays
 *  beside its code. Held by `../module-boundaries.test.ts`. Called by: `extractor/pdf.ts`,
 *  `tables/render/pdf-table-render.ts`. */
export { buildPageLinkTie, fillBetween } from "./pdf-links";
// The published schemes: the IR reads the same rule (`lib/pdf-first-party.ts` hands it out).
export { PUBLISHED_LINK_SCHEME_PATTERN } from "./link-schemes";
