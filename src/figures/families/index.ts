/** CASE FAMILIES OF A FIGURE'S INK: which curved fills a figure may draw, and which ink the general count misses (the
 *  trajectory decided on 13/12/2026: every new case becomes a family; later, their specimens train a small embedded
 *  model).
 *  The reader keeps a fill's curves as chords (`extractor/pdf-ops.ts#flattenPathSubpaths`, 14/12/2026), but drawing every
 *  curved fill took logos and watermarks: a prototype that lifted the refusal for all of them moved 19 pages of 149 PDFs,
 *  3 of them false (38-SOP p1 and p7, the « WITHDRAWN » watermark swallowed the page; 26-Livret p8, two logos swallowed
 *  their paragraphs). So the refusal « curve » stays, and a family opens it, one group of touching fills at a time.
 *  The families of chart ink (`INK_FAMILIES`) are read the other way: they CONFIRM a group as a chart's ink that the
 *  general count (two solids or two oblique strokes) misses (`inkFamilyOf`, 06 p63's single line, 14/12/2026).
 *  Decides: which family, if any, holds one group's facts (`curveFamilyOf`, `inkFamilyOf`), which holds a row of
 *  pictograms with big numbers beside them (`keyFigureFamilyOf`, 16/12/2026; its facts `./key-figure-facts.ts`), and which
 *  holds one fill as a chart's bars (`barFamilyOf`, 16/12/2026; its facts `./bar-facts.ts`).
 *  NOT here: the facts (`./curve-facts.ts`, `./rectangle-facts.ts`, `./ink-facts.ts`), the general refusal
 *  (`../vector-figures.ts#refusal`, which calls this).
 *  Called by: `../vector-figures.ts`, `../shape-figures.ts`, `../key-figure-blocks.ts`, `../figure-frames.ts`.
 *
 *  Facts measured on 14/12/2026 (149 PDFs; every value is a starting value to calibrate):
 *  | fact                          | markers (06 p38, p63: 30 discs) | pies (06 p78, p82, p87, p134: 6) | the others                   |
 *  | largest side of a fill        | 5.04 pt                         | 111 to 210 pt                    | bullets 3.75; watermark 100  |
 *  | off square of a fill          | 0.00 pt                         | -                                | -                            |
 *  | fill centre to nearest stroke | 0.01 to 0.09 pt                 | -                                | bullets 270 to 352; dgf 3.35 |
 *  | slices fitted on one circle   | -                               | 2 to 4 (a 0 % sliver apart)      | watermark 0 (letters with holes) |
 *  | arc residual                  | -                               | 0.01 to 0.02 pt                  | -                            |
 *  | radius spread                 | -                               | 0.00 to 0.08 pt                  | -                            |
 *  | turn of the slices            | -                               | 1.00                             | -                            |
 *  Rounded rectangles (`./rectangle-facts.ts`): dgf p2, 33 bars in groups of 2 and 31, widths and feet 0.00 pt apart,
 *  no word inside; 19-pmogo p9 and p10, 11 boxes in groups of 2 and 3, each holding words. Pies, markers, bullets and
 *  the watermark's letters hold no rounded rectangle. */
import type { BarFacts } from "./bar-facts";
import { BARS_ON_AN_AXIS } from "./bars-on-an-axis";
import type { CurveFacts } from "./curve-facts";
import type { InkFacts } from "./ink-facts";
import type { KeyFigureFacts } from "./key-figure-facts";
import { KEY_FIGURES } from "./key-figures";
import { LEVEL_BAR_IN_A_CELL, type CellBarFacts } from "./cell-bars";
import { PICTURE_CHART_IN_ITS_FRAME, type FramedPictureFacts } from "./framed-pictures";
import { LEGEND_ENTRY, type LegendFacts } from "./legend-entries";
import { LINE_ON_SCALE } from "./line-on-scale";
import { OUTLINED_LABELS } from "./outlined-labels";
import { PAINTED_SHAPES } from "./painted-shapes";
import type { PictureFacts } from "./picture-facts";
import { PIE_CHART } from "./pie-chart";
import { POINT_MARKERS } from "./point-markers";
import { ROUNDED_BARS } from "./rounded-bars";
import { ROUNDED_BOXES } from "./rounded-boxes";

export { barFactsOf, type BarFacts } from "./bar-facts";
export { curveFactsOf, type CurvedFill, type CurveFacts, type Segment } from "./curve-facts";
export { inkFactsOf, scalesOf, type InkFacts, type InkMark, type Scales } from "./ink-facts";
export {
  isPictogram,
  keyFigureRowsOf,
  type KeyFigureFacts,
  type KeyFigureRow,
  type KeyFigureRun,
} from "./key-figure-facts";
export { pictureFactsOf, type PictureFacts, type PictureMark } from "./picture-facts";
export type { FramedPictureFacts } from "./framed-pictures";
export { cellBarFactsOf, type BarSegment, type CellBarFacts } from "./cell-bars";
export { legendFactsOf, type LegendFacts, type LegendMark, type LegendRun } from "./legend-entries";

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
  /** Each piece holds its own words: the alternative text reads them piece by piece, as framed charts (19-pmogo p10). */
  readonly readsByPiece?: true;
  readonly specimens: readonly CurveFamilySpecimen[];
}

/** A family of CHART INK: a group of marks the general count (two solids, two oblique strokes) misses. */
export interface InkFamily {
  readonly name: string;
  readonly applies: (facts: InkFacts) => boolean;
  readonly specimens: readonly CurveFamilySpecimen[];
}

/** A family of PAINTED SHAPES: a group of marks holding pictures, which the reading by shapes draws with them
 *  (`../shape-figures.ts`), where every other reading refuses a picture. */
export interface PictureFamily {
  readonly name: string;
  readonly applies: (facts: PictureFacts) => boolean;
  readonly specimens: readonly CurveFamilySpecimen[];
}

/** A family of KEY FIGURES: a row of pictograms with big numbers beside them, drawn as one picture
 *  (`../key-figure-blocks.ts`). */
export interface KeyFigureFamily {
  readonly name: string;
  readonly applies: (facts: KeyFigureFacts) => boolean;
  readonly specimens: readonly CurveFamilySpecimen[];
}

/** A family of BARS: one fill whose pieces are a chart's bars, which the height rule of a bar misses
 *  (`../figure-frames.ts#holdsChartInk`, 16/12/2026; its facts `./bar-facts.ts`). */
export interface BarFamily {
  readonly name: string;
  readonly applies: (facts: BarFacts) => boolean;
  readonly specimens: readonly CurveFamilySpecimen[];
}

/** A family of LEGEND ENTRIES: a long line after a chart's colour swatch, which is no prose (`../vector-figures.ts`,
 *  17/12/2026; its facts `./legend-entries.ts`). */
export interface LegendFamily {
  readonly name: string;
  readonly applies: (facts: LegendFacts) => boolean;
  readonly specimens: readonly CurveFamilySpecimen[];
}

/** A family of FRAMED PICTURES: a chart exported as a picture inside its closed frame, its labels text over it
 *  (`../framed-pictures.ts`, 17/12/2026; its facts `./framed-pictures.ts`). */
export interface FramedPictureFamily {
  readonly name: string;
  readonly applies: (facts: FramedPictureFacts) => boolean;
  readonly specimens: readonly CurveFamilySpecimen[];
}

/** A family of BARS IN A CELL: a drawing in a table cell, published as a picture in it (`../cell-bars.ts`, 17/12/2026;
 *  its facts `./cell-bars.ts`). */
export interface CellBarFamily {
  readonly name: string;
  readonly applies: (facts: CellBarFacts) => boolean;
  readonly specimens: readonly CurveFamilySpecimen[];
}

/** The first family that applies holds the group: rounded boxes before rounded bars, since a row of boxes holding words
 *  lines up as bars do, and only the boxes read piece by piece (review of 14/12/2026). */
export const CURVE_FAMILIES: readonly CurveFamily[] = [
  POINT_MARKERS,
  PIE_CHART,
  ROUNDED_BOXES,
  ROUNDED_BARS,
  OUTLINED_LABELS,
];
export const INK_FAMILIES: readonly InkFamily[] = [LINE_ON_SCALE];
export const PICTURE_FAMILIES: readonly PictureFamily[] = [PAINTED_SHAPES];
export const KEY_FIGURE_FAMILIES: readonly KeyFigureFamily[] = [KEY_FIGURES];
export const BAR_FAMILIES: readonly BarFamily[] = [BARS_ON_AN_AXIS];
export const LEGEND_FAMILIES: readonly LegendFamily[] = [LEGEND_ENTRY];
export const CELL_BAR_FAMILIES: readonly CellBarFamily[] = [LEVEL_BAR_IN_A_CELL];
export const FRAMED_PICTURE_FAMILIES: readonly FramedPictureFamily[] = [PICTURE_CHART_IN_ITS_FRAME];

/** The family that holds a group's facts; `undefined` when none does, and the figure is refused as today. */
export const curveFamilyOf = (facts: CurveFacts): CurveFamily | undefined =>
  CURVE_FAMILIES.find((family) => family.applies(facts));

/** The family of chart ink that holds a group's facts; `undefined` when none does. */
export const inkFamilyOf = (facts: InkFacts): InkFamily | undefined =>
  INK_FAMILIES.find((family) => family.applies(facts));

/** The family of painted shapes that holds a group's facts; `undefined` when none does. */
export const pictureFamilyOf = (facts: PictureFacts): PictureFamily | undefined =>
  PICTURE_FAMILIES.find((family) => family.applies(facts));

/** The family of key figures that holds a row's facts; `undefined` when none does. */
export const keyFigureFamilyOf = (facts: KeyFigureFacts): KeyFigureFamily | undefined =>
  KEY_FIGURE_FAMILIES.find((family) => family.applies(facts));

/** The family of bars that holds one fill's facts; `undefined` when none does. */
export const barFamilyOf = (facts: BarFacts): BarFamily | undefined =>
  BAR_FAMILIES.find((family) => family.applies(facts));

/** The family of legend entries that holds a run's facts; `undefined` when none does, or when no swatch stands before it. */
export const legendFamilyOf = (facts: LegendFacts | undefined): LegendFamily | undefined =>
  facts === undefined ? undefined : LEGEND_FAMILIES.find((family) => family.applies(facts));

/** The family of framed pictures that holds a frame's facts; `undefined` when none does. */
export const framedPictureFamilyOf = (facts: FramedPictureFacts): FramedPictureFamily | undefined =>
  FRAMED_PICTURE_FAMILIES.find((family) => family.applies(facts));

/** The family of bars in a cell that holds a cell's facts; `undefined` when none does. */
export const cellBarFamilyOf = (facts: CellBarFacts): CellBarFamily | undefined =>
  CELL_BAR_FAMILIES.find((family) => family.applies(facts));
