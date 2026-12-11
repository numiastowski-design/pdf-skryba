/** The page-plan module, its ONE entry (11/12/2026): the plan that holds a page's cuts and records the slices it is read
 *  in (`./pdf-page-plan.ts`), and the page read with its large images, its bands turned into one-row tables or prose
 *  (`./pdf-image-anchors.ts`). NOT here: the band reading (`reading/`), where an image stands among the lines
 *  (`images/`), the column lines (`columns/`). No `rules.ts`: each threshold stays beside its code;
 *  `DEFAULT_BAND_LAYOUT` leaves it as the default of an option, not a threshold. Held by `../module-boundaries.test.ts`.
 *  Called by: `extractor/pdf.ts`, `extractor/pdf-page-stages.ts`. */
export { createPagePlanReader, type PagePlan, type PagePlanReader } from "./pdf-page-plan";
export { DEFAULT_BAND_LAYOUT, readPageWithImages, type BandLayout } from "./pdf-image-anchors";
