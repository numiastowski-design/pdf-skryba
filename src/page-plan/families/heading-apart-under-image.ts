/** FAMILY « HEADING APART UNDER AN IMAGE »: a one-line heading that stands a clear gap under a picture, larger than the
 *  page's body and read as a heading by the paragraph builder. The general rule took it as the picture's caption: it
 *  differs from the text after it and stands apart (06-sshrcs p42, p46, p49, p55: « New in 2023-24 » under the yellow
 *  pictogram of a « See the Joint Initiatives section… » note). The heading went into the picture's cell.
 *
 *      ┌────┐  See the Joint Initiatives section for …
 *      │ ✿  │  … Research Initiative.
 *      └────┘
 *              ← 6.8 to 20.9 pt: no caption stands this far
 *      New in 2023-24          (12.96 pt bold, body 11 pt, a heading)
 *      ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬
 *
 *  Measured on 16/12/2026 over the 193 fixture PDFs, every caption the general rule found:
 *   - these headings (p26, p42, p46, p49, p55; on p26 the row is not in a column zone, and the heading came before the
 *     note): the line's top 6.82 to 20.9 pt under the picture, 0.53 to
 *     1.61 of its size; 12.96 pt on an 11 pt body; read as headings.
 *   - captions (06-sshrcs p8, four bold 11.04 pt labels on a 9 pt body): 0.45 to 0.55 pt INTO the picture (-0.05 of
 *     their size); read as paragraphs. The synthetic pages drawn from sd-2479793 p1 and sd-5832532 p1
 *     (`../pdf-image-anchors.zones.test.ts`): 0 to 2 pt under, 0.25 of their size at most.
 *  Two readings of « heading » must agree, the size above the body and the paragraph builder's heading; else the
 *  caption stays as today.
 *  Decides: the condition of this family. NOT here: the measuring (`../pdf-captions.ts#captionFactsOf`).
 *  Called by: `./index.ts`. */
import type { CaptionFamily } from "./index";

/** Starting value to calibrate: the gap between the picture's bottom and the line's top, in sizes of the line, above
 *  which a line is no caption (captions 0.25 at most; these headings 0.53 at least). */
const MIN_GAP_SIZES = 0.4;

export const HEADING_APART_UNDER_IMAGE: CaptionFamily = {
  name: "heading apart under an image",
  applies: (facts) => facts.lines === 1 && facts.aboveBody && facts.readAsHeading && facts.gapSizes > MIN_GAP_SIZES,
  specimens: [42, 46, 49, 55].map((page) => ({
    file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
    page,
    notCaption: "New in 2023-24",
    date: "2026-12-16",
    why: "the heading under a pictogram's row went into the picture's cell, so the row could not be two columns",
  })),
};
