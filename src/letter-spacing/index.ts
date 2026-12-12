/** The letter-spacing module, its ONE entry (11/12/2026): a run that came out letter-spaced (« L I V R E T ») takes back
 *  the text of its glyphs when both readings agree (`./pdf-letter-spacing.ts`), and so does a run holding a tracked
 *  word (« p e ut », `./tracked-word-runs.ts`). Its thresholds stay beside their code,
 *  so there is no `rules.ts`. Held by `../module-boundaries.test.ts`. Called by: `extractor/pdf.ts`. */
export { respaceLetterSpacedRuns } from "./pdf-letter-spacing";
