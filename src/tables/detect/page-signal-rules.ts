/** The shape of the other families' verdicts the table detector's page walk applies (`./pdf-table-detector.ts`), filled
 *  by the page assembly (`extractor/pdf-open.ts#PAGE_SIGNAL_RULES`). Types only: the values are the families'. */
import type { ProseColumnRules } from "./prose-column-cut";

/** The other families' page verdicts the walk applies, handed in by the page assembly
 *  (`extractor/pdf-open.ts#PAGE_SIGNAL_RULES`; seal review of 11/12/2026): the walk collects for every family, the
 *  thresholds stay theirs. */
export interface PageSignalRules {
  /** The columns' prose-column verdict (`ProseColumnRules`). */
  readonly proseColumns: ProseColumnRules;
  /** Above this share of the page a fill is the paper, no mark (`columns/rules.ts#PAPER_SHARE`). */
  readonly paperShare: number;
  /** The share of the page one image covers on a scan (`images/rules.ts#FULL_PAGE_IMAGE_COVERAGE`). */
  readonly fullPageImageCoverage: number;
  /** Above this many body sizes an image is a block (`images/rules.ts#INLINE_IMAGE_MAX_HEIGHT_RATIO`). */
  readonly inlineImageMaxHeightRatio: number;
}

/** The verdicts the walk itself applies. */
export type WalkRules = Pick<PageSignalRules, "paperShare" | "fullPageImageCoverage">;
