/** FAMILY « PICTURE CHART IN ITS FRAME »: a chart Word exported as a picture (a 3-D pie), its data labels, title and legend
 *  left as text over and around it, inside the chart's closed frame. The picture was published alone and its labels
 *  came out as loose paragraphs, so no value could be matched to its slice (55-PA p15 and p17; owner, 17/12/2026: the
 *  labels and the legend stay in the picture). Two readings agree: the frame (one picture, nothing but short labels) and
 *  the labels on the picture (data labels within one em of it).
 *  What it must not take: a photograph and its caption in a frame (no label on the picture); a frame holding prose.
 *  Decides: the facts of one frame and the condition of this family. Called by: `../framed-pictures.ts`. Pure. */
import type { FramedPictureFamily } from "./index";

/** What is measured on one closed frame. */
export interface FramedPictureFacts {
  /** The pictures whose centre lies in the frame. */
  readonly pictures: number;
  /** The frame's runs whose box lies within one em (their size) of the picture's box. */
  readonly onPicture: number;
  /** The frame's runs that are turned, or read as prose (`../figure-labels.ts#proseRuns`, or twelve words). */
  readonly notLabels: number;
}

/** Starting values to calibrate, measured on 17/12/2026: 55-PA p15 holds 6 labels on its picture, p17 5 (of 5 slices);
 *  a photograph's caption stands under it, none on it. */
const MIN_ON_PICTURE = 3;

export const PICTURE_CHART_IN_ITS_FRAME: FramedPictureFamily = {
  name: "picture chart in its frame",
  applies: (facts) => facts.pictures === 1 && facts.notLabels === 0 && facts.onPicture >= MIN_ON_PICTURE,
  specimens: [
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 15,
      alt: "DISPOSITION OF REQUESTS",
      gone: "2 946",
      date: "2026-12-17",
      why: "a pie exported as a picture: its data labels and legend loose paragraphs, no value matched to its slice",
    },
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 17,
      alt: "COMPLETION TIME",
      gone: "84%",
      date: "2026-12-17",
      why: "the same, the percentages above the picture in another order than the slices",
    },
  ],
};
