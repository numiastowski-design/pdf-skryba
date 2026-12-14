/** FAMILY « HEADING FACE UNDER AN IMAGE »: a one-line bold intertitle right under a page-top logo, in the face of the
 *  page's other intertitles. The general rule took it as the logo's caption: it differs from the paragraph after it and
 *  stands apart (`40-School-Improvement-Planning-Word365` p1, « Purpose » in the bold 12 pt face of « Key feature 1 »
 *  and « Key feature 2 » further down). A heading must never become a caption (backlog of 14/12/2026; held back as a
 *  known setback on 07/12/2026).
 *  Bold only: a caption in a plain or italic face may share it with footnotes or body text. Lines right under another
 *  image are not counted (`../pdf-captions.ts#captionFactsOf`): two figure captions in one face stay captions.
 *  Decides: the condition of this family. NOT here: the measuring, the caption rule.
 *  Called by: `./index.ts`. */
import type { CaptionFamily } from "./index";

export const HEADING_FACE_UNDER_IMAGE: CaptionFamily = {
  name: "heading face under an image",
  applies: (facts) => facts.lines === 1 && facts.strong && facts.sameFaceLinesElsewhere >= 1,
  specimens: [
    {
      file: "pdf/40-School-Improvement-Planning-Word365.pdf",
      page: 1,
      notCaption: "Purpose",
      date: "2026-12-14",
      why: "backlog of 14/12/2026: a heading must never be a caption",
    },
  ],
};
