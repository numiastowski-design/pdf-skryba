/** FAMILY « SINGLE LINE AT THE TEXT EDGE »: a one-line paragraph of prose that nearly fills a wide container sits near
 *  its centre, so the general rule called it centred (55-PA p3: « The Privacy Act (PA) protects … » 72 → 537.9 in a
 *  container 30.8 → 580.9, the reader cutting that page's prose into one-line paragraphs). Its left edge is the text's:
 *  another line around it, which the general rule does not call centred, starts there too. A single line whose left
 *  edge lies strictly within `SAME_LINE_PT` of such a line is never centred. Accepted consequence (owner, 15/12/2026):
 *  05-libya p1's one-line title (57.7) shares the edge of « ABSTRACT » (56.8) and goes back to left.
 *  Read for a picture alone on its line too (`../picture-alignment.ts`, 17/12/2026): `01-osfi` p4 to p8, screenshots
 *  starting where a list's text starts (0.02 pt apart), stay left; the centred pictures of the fixtures lie 18.9 to 36 pt
 *  from any text's left edge.
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import { SAME_LINE_PT } from "../rules";
import type { AlignmentFamily } from "./index";

/** How many left edges of `sorted` (ascending), up to `atMost`, lie strictly within `SAME_LINE_PT` of `left`: the first
 *  edge above `left - SAME_LINE_PT` is found by halves, then counted on. O(log n + atMost) per block, so a segment of n
 *  one-line blocks costs O(n log n), not O(n²) (review of 15/12/2026). */
export const leftsNear = (sorted: readonly number[], left: number, atMost: number): number => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (sorted[middle]! > left - SAME_LINE_PT) high = middle;
    else low = middle + 1;
  }
  let count = 0;
  while (count < atMost && low + count < sorted.length && sorted[low + count]! < left + SAME_LINE_PT) count += 1;
  return count;
};

export const SINGLE_LINE_AT_TEXT_EDGE: AlignmentFamily = {
  name: "single line at the text edge",
  refuses: ["center"],
  applies: ({ lines, uncentredLefts }) => lines.length === 1 && leftsNear(uncentredLefts, lines[0]!.left, 1) === 1,
  specimens: [
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 3,
      selects:
        /^(The Privacy Act \(PA\) protects|correct inaccurate personal information|Section 72 of the PA requires|This report describes how CSC)/u,
      align: "left",
      date: "2026-12-15",
      why: "one-line paragraphs of prose on the text's left edge, read as centred",
    },
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 3,
      selects: /^(2021-2022 Annual Report to Parliament on the Privacy Act|3)$/u,
      align: "center",
      date: "2026-12-15",
      why: "the running header and the page number, on no uncentred line's edge: they stay centred",
    },
  ],
};
