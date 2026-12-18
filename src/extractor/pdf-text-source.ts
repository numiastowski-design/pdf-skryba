/** The runs of the TEXT SOURCE, what a conservation check reads of each page (`model/pdf-conservation-source.ts`).
 *  NOT here: the letter-level reference (`./pdf.ts#letterReference`), what the reader removed on purpose
 *  (`./pdf-page-stages.ts`). Moved out of `./pdf.ts` on 18/12/2026.
 *  Called by: `./pdf.ts`. */
import type { TextSourceRun } from "../model";
import { withRaisedRunsOnTheirLine } from "../superscript";
import type { PdfTextRun } from "./pdf-source";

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
