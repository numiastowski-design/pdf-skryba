/** The stacked fractions of every page written in their line, before anything lays the page out: in the items the layout
 *  reads, and in the text a conservation check reads (the same rewriting: « 1/2 » is one word on both sides).
 *  NOT here: what a stacked fraction is and how it is written (`lines/stacked-fractions.ts`).
 *  Called by: `./pdf.ts`. */
import type { GridRule } from "../grid-page";
import type { GridBand } from "../layout";
import { inlineStackedFractions } from "../lines";
import type { EnrichedRuns } from "./pdf-run-enrichment";

/** `enriched` with the fractions written in; its `originalOf` leads their pieces back to the reader's runs. */
export function withFractionsInLine(
  enriched: EnrichedRuns,
  rulesByPage: ReadonlyMap<number, readonly GridRule[]>,
  bandsByPage: readonly (readonly GridBand[])[],
): EnrichedRuns {
  const { originalOf } = enriched;
  const written = (pages: EnrichedRuns["items"]): EnrichedRuns["items"] =>
    pages.map((runs, pageIndex) =>
      inlineStackedFractions(runs, rulesByPage.get(pageIndex) ?? [], bandsByPage[pageIndex] ?? [], (copy, source) =>
        originalOf.set(copy, originalOf.get(source) ?? source),
      ),
    );
  return { items: written(enriched.items), originalOf, respaced: written(enriched.respaced) };
}
