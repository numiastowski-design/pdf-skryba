/** The runs of every page made ready for the layout, before anything reads them: letter-spaced runs take back their
 *  glyphs' text (`letter-spacing/`), linked runs carry their link spans and linked glyphs their `href` (`links/`), and
 *  a rotated line of several runs becomes one run (`lines/`). Each copy is led back to the reader's own run.
 *  NOT here: what any family decides from the runs; the conservation source itself, assembled by `./pdf.ts`, which takes
 *  the respaced runs from here. Moved out of `./pdf.ts` on 12/12/2026 (one role, and its size cap).
 *  Called by: `./pdf.ts`. */
import { respaceLetterSpacedRuns } from "../letter-spacing";
import { gatherRotatedLines } from "../lines";
import { buildPageLinkTie } from "../links";
import type { PdfLinkSpan, PositionedItem } from "../model";
import type { GlyphFragment } from "./glyph-positions";
import type { PdfSource, PdfTextRun } from "./pdf-source";

/** The runs of every page after the two enrichments that need glyphs, and the way back to the reader's own runs. */
export interface EnrichedRuns {
  readonly items: PdfTextRun[][];
  /** Leads from a copy (a letter-spaced run, a run carrying link spans) to the original run: the bold keys read
   *  that one. */
  readonly originalOf: Map<PositionedItem, PdfTextRun>;
  /** Each page's runs as the letter-spacing module left them, one for one with the reader's runs: the text the
   *  conservation check reads, so that a word the reader took back whole is whole there too (12/12/2026). */
  readonly respaced: PdfTextRun[][];
}

/** The page's glyphs, each glyph of a linked word copied with its `href`. Called only when some glyph is linked. */
const withLinkedGlyphs = (glyphs: GlyphFragment[], hrefByGlyph: ReadonlyMap<GlyphFragment, string>): GlyphFragment[] =>
  glyphs.map((glyph) => {
    const href = hrefByGlyph.get(glyph);
    return href === undefined ? glyph : { ...glyph, href };
  });

/** The runs, each run a link covers copied with its link spans and led back to the reader's run; the same array when no
 *  run is linked. */
const withLinkSpans = (
  runs: PdfTextRun[],
  spans: ReadonlyMap<PdfTextRun, PdfLinkSpan[]>,
  originalOf: Map<PositionedItem, PdfTextRun>,
): PdfTextRun[] => {
  if (spans.size === 0) return runs;
  return runs.map((run) => {
    const links = spans.get(run);
    if (links === undefined) return run;
    const copy = { ...run, links };
    originalOf.set(copy, originalOf.get(run) ?? run);
    return copy;
  });
};

/**
 * Letter-spaced runs take the glyphs' text before anything reads the runs (`letter-spacing/pdf-letter-spacing.ts`). The glyphs are read
 * once per page, by the caller. `originalOf` leads back to the reader's own run: the bold keys read that one. The conservation
 * check reads the respaced runs (`respaced`, 12/12/2026), so that it never puts back the spaces the reader took out.
 * Then each run a link covers becomes a copy carrying its link spans (`pdf-links.ts`), led back to the reader's run too;
 * and each glyph of a linked word a copy carrying its `href`, which a table cell reads (`tables/render/pdf-table-render.ts`).
 * `glyphsByPage` is updated in place with the linked glyphs.
 */
export const enrichRuns = (
  source: PdfSource,
  readItems: readonly (readonly PdfTextRun[])[],
  glyphsByPage: GlyphFragment[][],
): EnrichedRuns => {
  const originalOf = new Map<PositionedItem, PdfTextRun>();
  const respacedByPage: PdfTextRun[][] = [];
  const items = readItems.map((runs, pageIndex) => {
    const glyphs = glyphsByPage[pageIndex]!;
    const respaced = respaceLetterSpacedRuns(runs, glyphs, (copy, source) => originalOf.set(copy, source));
    respacedByPage.push(respaced);
    const { spansByRun: spans, hrefByGlyph } = buildPageLinkTie(respaced, glyphs, source.pages[pageIndex]?.links ?? []);
    if (hrefByGlyph.size > 0) glyphsByPage[pageIndex] = withLinkedGlyphs(glyphs, hrefByGlyph);
    const linked = withLinkSpans(respaced, spans, originalOf);
    // A rotated line of several runs is one run, read along its own axis (`pdf-rotated-lines.ts`), led back to its first
    // run.
    return gatherRotatedLines(linked, (copy, source) =>
      originalOf.set(copy, originalOf.get(source) ?? source),
    ) as PdfTextRun[];
  });
  return { items, originalOf, respaced: respacedByPage };
};
