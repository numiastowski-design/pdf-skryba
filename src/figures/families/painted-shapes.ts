/** FAMILY « SHAPES PAINTED WITH PICTURES »: a diagram of Word shapes, each with its shadow or its glow exported as a
 *  picture around it (05-libya p3 and p4: « Figure 1: Concept of Organization Theory » came out as loose words and a
 *  refused figure; owner, 15/12/2026: drawn, its pictures with their own pixels). A photograph framed by a shape is
 *  inside no shadow: every picture of the group but `MAX_LOOSE` must be a shape's shadow, glow or text box.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { PictureFamily } from "./index";

/** Starting value to calibrate. Two pictures on a shape at least (05-libya p3: 17 of 18, p4: 3 of 3). */
const MIN_WRAPPING = 2;
/** Starting value to calibrate. A shadow whose shape the page cut lies on no shape (05-libya p3: one arrow's, of 18
 *  pictures). */
const MAX_LOOSE = 1;

export const PAINTED_SHAPES: PictureFamily = {
  name: "shapes painted with pictures",
  applies: (facts) =>
    facts.wrapping >= MIN_WRAPPING && facts.pictures - facts.wrapping - facts.insideShapes <= MAX_LOOSE,
  specimens: [
    {
      file: "diagrammes-reel/05-libya-qatar-org-structure-Word.pdf",
      page: 3,
      alt: "Organization design and change",
      gone: "Organization design and",
      date: "2026-12-15",
      why: "Word shapes with their shadows as pictures: the figure refused, its words loose text",
    },
    {
      file: "diagrammes-reel/05-libya-qatar-org-structure-Word.pdf",
      page: 4,
      alt: "Customers, Suppliers, Other people outside",
      gone: "Other people outside",
      date: "2026-12-15",
      why: "the same drawing's second page",
    },
  ],
};
