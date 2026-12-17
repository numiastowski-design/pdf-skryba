/** FAMILY « OUTLINED LABELS »: a chart's axis labels drawn as their glyphs' outlines, one curved fill per label, in a row
 *  of labels alike. 55-PA p11 and p14 (Word charts): the category labels (« 2013-2014 », turned 45°) are no text, but
 *  fills of 316 to 354 curves; the chart was refused for its lost curves and only its value labels came out, as loose
 *  paragraphs (owner, 17/12/2026: « Il faut dessiner le graphique ! »). Two readings agree: the shape of lettering (many
 *  contours, each the size of a glyph) and the row (labels alike on one foot).
 *  What it must not take: a watermark's letters (38-SOP p1: one or two contours each, 59 to 100 pt), a logo (one group
 *  alone on its row; dgf p1: one contour of 25 pt), a pie's slices or a marker (one contour each).
 *  Decides: the condition of this family. Called by: `./index.ts`. */
import type { CurveFamily } from "./index";

/** Starting values to calibrate, measured on 17/12/2026: the labels hold 9 to 14 contours each (55-PA p11 and p14), the
 *  others 1 or 2; their largest contour is 6.0 to 6.8 pt, a watermark's letter 59 to 100 pt, the dgf logo 25 pt; nine
 *  labels on p11's row, five on p14's, a logo alone. */
const MIN_CONTOURS = 4;
const MAX_CONTOUR_PT = 12;
const MIN_ROW = 3;

export const OUTLINED_LABELS: CurveFamily = {
  name: "outlined labels",
  applies: (facts) =>
    facts.fewestContours >= MIN_CONTOURS && facts.largestContour <= MAX_CONTOUR_PT && facts.rowMates >= MIN_ROW,
  specimens: [
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 11,
      alt: "Production in Previous Fiscal Years",
      gone: "9 000 000",
      date: "2026-12-17",
      why: "a line chart whose year labels are outlines: refused for its curves, its values loose paragraphs",
    },
    {
      file: "pdf/55-PA-Annual-Report-2022-Word.pdf",
      page: 14,
      alt: "PRIVACY REQUEST WORKLOAD",
      gone: "40 000",
      date: "2026-12-17",
      why: "a bar chart whose year labels are outlines: refused for its curves, its values and legend loose paragraphs",
    },
  ],
};
