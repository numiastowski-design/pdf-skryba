/** FAMILY « ROTATED TEXT »: a block one of whose lines is written in a turned direction (the reader's fact,
 *  `PositionedItem.isRotated`, carried to `Line.isRotated`) takes no alignment. Measured 15/12/2026: 47-GrandSoissons
 *  p29 to p40 carry `/Rotate 90`, which the reader does not apply to the content; every word of p30 is a turned run, its
 *  lines glued across the columns of a landscape table, and the general rule read them against the portrait container
 *  (13 blocks of p30 aligned, « 2/4 » included). A turned line's edges are not where the reader sees the text.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { AlignmentFamily } from "./index";

export const ROTATED_TEXT: AlignmentFamily = {
  name: "rotated text",
  refuses: ["center", "right"],
  applies: ({ lines }) => lines.some((line) => line.isRotated === true),
  specimens: [
    {
      file: "pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf",
      page: 30,
      selects: /.*/u,
      align: "left",
      date: "2026-12-15",
      why: "a page with /Rotate 90 read unrotated: no block of it is aligned, « 2/4 » included (owner, 15/12/2026)",
    },
    {
      file: "pdf/47-GrandSoissons-Deliberations-2022-PDFium.pdf",
      page: 29,
      selects: /.*/u,
      align: "left",
      date: "2026-12-15",
      why: "the first page of the same landscape table",
    },
  ],
};
