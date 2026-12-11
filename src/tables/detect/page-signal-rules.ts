/** The shape of the other families' verdicts the table detector's page walk applies (`./pdf-table-detector.ts`), filled
 *  by the page assembly (`extractor/pdf-open.ts#PAGE_SIGNAL_RULES`). Types only: the values are the families'. */
import type { Fragment } from "doc-ir/internal";

/** A page's lines read as prose columns or not, as the columns hand it (`columns/column-discriminant.ts#readProseColumns`),
 *  each stage measured at most once. */
export interface ProseColumnReading {
  /** Stage 1: the abscissa where the page cuts into two bands, if it does. */
  gutter(): { cut: number } | undefined;
  /** Stage 2: a repeated second line-spacing rhythm, positive proof of a table. */
  secondRhythm(): boolean;
  /** Stage 3: the cut of a page read as two columns of prose, the rhythm measured only once a gutter exists. */
  proseCut(): number | undefined;
}

/** The other families' page verdicts the walk applies, handed in by the page assembly
 *  (`extractor/pdf-open.ts#PAGE_SIGNAL_RULES`; seal review of 11/12/2026): the walk collects for every family, the
 *  thresholds stay theirs. */
export interface PageSignalRules {
  /** The columns' prose reading of a page's lines (`ProseColumnReading`): a reading, not their rules (11/12/2026). */
  readonly readProseColumns: (fragmentsByLine: readonly Fragment[][]) => ProseColumnReading;
  /** Above this area a fill is the paper, no mark: the columns' judgement of a page of these sides
   *  (`columns/rules.ts#paperAreaOf`, 11/12/2026: an area, not their share). */
  readonly paperAreaOf: (pageWidth: number, pageHeight: number) => number;
  /** The share of the page one image covers on a scan (`images/rules.ts#FULL_PAGE_IMAGE_COVERAGE`). */
  readonly fullPageImageCoverage: number;
  /** Above this many body sizes an image is a block (`images/rules.ts#INLINE_IMAGE_MAX_HEIGHT_RATIO`). */
  readonly inlineImageMaxHeightRatio: number;
}

/** The verdicts the walk itself applies. */
export type WalkRules = Pick<PageSignalRules, "paperAreaOf" | "fullPageImageCoverage">;
