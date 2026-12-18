/** The text a conservation check reads, as the extraction hands it over: the runs reduced to text and geometry, and the
 *  second reading of the letters control.
 *  Decides: nothing. NOT here: what the reader removed on purpose (`./pdf-page-stages.ts`), which runs are read (`./pdf.ts`), what a check makes of them (`../model/pdf-conservation-source.ts`).
 *  Moved out of `./pdf.ts` on 18/12/2026 (its size). Called by: `./pdf.ts`. */
import type { PdfExtractResult, TextSourceRun } from "../model";
import { withRaisedRunsOnTheirLine } from "../superscript";
import type { PdfSource, PdfTextRun } from "./pdf-source";

/** The text cycles of every page for a letters control, and the pages the table stage laid out, with the bands of their
 *  rendered tables. A page laid by the table stage keeps its own interleaving: the control judges the order of its prose
 *  outside the bands. No structure-tree order (trial of 09/12/2026): the control judges the geometry's, as the layout. */
export const letterReference = (
  source: PdfSource,
  tableBandsByPage: ReadonlyMap<number, readonly { top: number; bottom: number }[]>,
): PdfExtractResult["textSource"]["reference"] => ({
  pages: source.pages.map((page) => page.reference ?? []),
  ...(tableBandsByPage.size > 0
    ? {
        tableBandsByPage: new Map(
          [...tableBandsByPage].map(([page, bands]) => [page, bands.map((band) => ({ ...band }))]),
        ),
      }
    : {}),
});

/** A text run reduced to its text and geometry, for the text source. */
const toTextSourceRun = (run: PdfTextRun): TextSourceRun => ({
  text: run.text,
  x: run.x,
  y: run.y,
  width: run.width,
  fontSize: run.fontSize,
  hasEOL: run.hasEOL,
});

/** Each page's runs for the check, a raised run inside a word on that word's line (`superscript/text-source.ts`). */
export const textSourceRunsOf = (pages: readonly (readonly PdfTextRun[])[]): TextSourceRun[][] =>
  pages.map((runs) => withRaisedRunsOnTheirLine(runs.map(toTextSourceRun)));
