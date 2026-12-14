/** CASE FAMILIES OF CURVED INK: which curved fills a figure may draw (the trajectory decided on 13/12/2026: every new
 *  case becomes a family; later, their specimens train a small embedded model).
 *  The reader keeps a fill's curves as chords (`extractor/pdf-ops.ts#flattenPathSubpaths`, 14/12/2026), but drawing every
 *  curved fill took logos and watermarks: a prototype that lifted the refusal for all of them moved 19 pages of 149 PDFs,
 *  3 of them false (38-SOP p1 and p7, the « WITHDRAWN » watermark swallowed the page; 26-Livret p8, two logos swallowed
 *  their paragraphs). So the refusal « curve » stays, and a family opens it, one group of touching fills at a time.
 *  Decides: which family, if any, holds one group's facts (`curveFamilyOf`).
 *  NOT here: the facts (`./curve-facts.ts`), the general refusal (`../vector-figures.ts#refusal`, which calls this).
 *  Called by: `../vector-figures.ts`.
 *
 *  Facts measured on 14/12/2026 (149 PDFs; every value is a starting value to calibrate):
 *  | fact                          | markers (06 p38, p63: 30 discs) | pies (06 p78, p82, p87, p134: 6) | the others                   |
 *  | largest side of a fill        | 5.04 pt                         | 111 to 210 pt                    | bullets 3.75; watermark 100  |
 *  | off square of a fill          | 0.00 pt                         | -                                | -                            |
 *  | fill centre to nearest stroke | 0.01 to 0.09 pt                 | -                                | bullets 270 to 352; dgf 3.35 |
 *  | group off square              | -                               | 0.00                             | diagram 0.67 to 0.74         |
 *  | fill nearest the group centre | -                               | 0.00 to 0.15 pt                  | watermark 113 to 228         | */
import type { CurveFacts } from "./curve-facts";
import { PIE_CHART } from "./pie-chart";
import { POINT_MARKERS } from "./point-markers";

export { curveFactsOf, type CurvedFill, type CurveFacts, type Segment } from "./curve-facts";

/** A page where the family was seen: the figure must still be drawn, its words in its picture and out of the text. */
export interface CurveFamilySpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** Words the picture's alternative text holds, in this order. */
  readonly alt: string;
  /** A label that was a paragraph before the family, and must no longer be one. */
  readonly gone: string;
  readonly date: string;
  readonly why: string;
}

export interface CurveFamily {
  readonly name: string;
  readonly applies: (facts: CurveFacts) => boolean;
  readonly specimens: readonly CurveFamilySpecimen[];
}

export const CURVE_FAMILIES: readonly CurveFamily[] = [POINT_MARKERS, PIE_CHART];

/** The family that holds a group's facts; `undefined` when none does, and the figure is refused as today. */
export const curveFamilyOf = (facts: CurveFacts): CurveFamily | undefined =>
  CURVE_FAMILIES.find((family) => family.applies(facts));
