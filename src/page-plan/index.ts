/** The page-plan module, its ONE entry (11/12/2026): the plan that holds a page's cuts and records the slices it is read
 *  in (`./pdf-page-plan.ts`), and the page read with its large images, its bands turned into one-row tables or prose
 *  (`./pdf-image-anchors.ts`), with the captions of its images (`./pdf-captions.ts`), the lines beside a picture
 *  (`./pdf-aside-figures.ts`), the lines a drawn frame holds (`./pdf-framed-blocks.ts`), which closed boxes are drawn frames in the flow
 *  (`./pdf-drawn-frames.ts`, 17/12/2026) and the row of a pictogram and its
 *  note (`./pdf-pictogram-note.ts`). NOT here: the band reading (`reading/`), where an image stands among the lines
 *  (`images/`), the column lines (`columns/`). No `rules.ts`: each threshold stays beside its code;
 *  the defaults of its two options (band layout, framed blocks) are applied inside it (`./pdf-image-anchors.ts`),
 *  never handed out (11/12/2026). Held by `../module-boundaries.test.ts`.
 *  Called by: `extractor/pdf.ts`, `extractor/pdf-page-stages.ts`. */
export { createPagePlanReader, type PagePlan, type PagePlanReader } from "./pdf-page-plan";
export { readPageWithImages, type BandLayout } from "./pdf-image-anchors";
export type { FramedBlocks } from "./pdf-framed-blocks";
export { paintBoxes, type FrameBox } from "./pdf-drawn-frames";
