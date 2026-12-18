/** FAMILY « ROTATED TEXT »: a block one of whose lines is written in a turned direction (the reader's fact,
 *  `PositionedItem.isRotated`, carried to `Line.isRotated`) takes no alignment. Measured 15/12/2026: 47-GrandSoissons
 *  p29 to p40 carry `/Rotate 90`, which the reader does not apply to the content; every word of p30 is a turned run, its
 *  lines glued across the columns of a landscape table, and the general rule read them against the portrait container
 *  (13 blocks of p30 aligned, « 2/4 » included). A turned line's edges are not where the reader sees the text.
 *  Since 17/12/2026 the reader turns those pages as shown (`extractor/page-rotation.ts`): their runs are no longer
 *  turned, and the family decides nothing there any more (measured 18/12/2026 on the whole document: never asked
 *  with a turned line); their two specimens left for a page where it still decides, 11-Brochure p1 (a chart's year
 *  labels turned 90°, read as one centred block). Swept the same day on the 80 bench PDFs: it holds there and on the
 *  OCR text of `Dominion-Saw-Works-1886` p3 and p5 (unreadable words), nowhere else.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { AlignmentFamily } from "./index";

export const ROTATED_TEXT: AlignmentFamily = {
  name: "rotated text",
  refuses: ["center", "right"],
  applies: ({ lines }) => lines.some((line) => line.isRotated === true),
  specimens: [
    {
      file: "pdf/11-Brochure-Deux-Colonnes.pdf",
      page: 1,
      selects: /^2023 2024 2025$/u,
      align: "left",
      date: "2026-12-18",
      why: "a bar chart's year labels, turned 90°, read as one block centred under the chart: a turned line takes none",
    },
  ],
};
