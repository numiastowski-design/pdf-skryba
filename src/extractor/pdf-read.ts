/** The document's reading under the families' own rules: the page assembly's side of the decoder stage's seal
 *  (11/12/2026). The decoder (`./pdf-source.ts`) applies three layout decisions it does not hold and imports no module;
 *  this file builds them from the modules' entries and hands them down (`PageReadingRules`).
 *  Decides: nothing; it wires. NOT here: the decisions themselves (`lines/`, `reading/`), nor the decoding.
 *  Called by: `./pdf-open.ts`, the first-party entry (`lib/pdf-first-party-reader.ts`), the tests and probes. */

import { joinCircularText, PAGE_RUN_RULES } from "../lines";
import { hoistAgainstTree } from "../reading";
import { readPdfSourceWith, type PageReadingRules, type PdfSource, type ReadPdfSourceOptions } from "./pdf-source";

/** The page reading's rules: the run cuts and the ring of letters are the lines', the hoist is the reading order's. */
export const PAGE_READING_RULES: PageReadingRules = {
  runs: PAGE_RUN_RULES,
  joinRuns: joinCircularText,
  hoistOrder: hoistAgainstTree,
};

/** The pages of a document, read under `PAGE_READING_RULES` (`./pdf-source.ts#readPdfSourceWith`). */
export const readPdfSource = (bytes: Uint8Array, options: ReadPdfSourceOptions = {}): Promise<PdfSource> =>
  readPdfSourceWith(bytes, PAGE_READING_RULES, options);
