/** The sentence module, its ONE entry (11/12/2026): whether a text ends its sentence (`./sentence-end.ts`). Its own
 *  module, small on purpose: the paragraphs read it to cut, and the join of cut paragraphs on the published page reads
 *  it through the light entry (`lib/pdf-light.ts`), which must load no layout code. Held by `../module-boundaries.test.ts`.
 *  NOT here: what a sentence going on looks like on the next line (each caller's own). */
export { endsSentence } from "./sentence-end";
