/** The cut-words module, its ONE entry (11/12/2026): whether the paper cut a word across two lines and what becomes of
 *  its hyphen (`./cut-word.ts`), and where a cut is legal in a word of a language (`./hyphenation.ts`, Knuth-Liang over
 *  the hyph-utf8 tables, `./hyphenation-fr.ts` and `./hyphenation-en.ts`). Each threshold stays beside its code, so
 *  there is no `rules.ts`; `CUT_MARK` leaves it as a protocol constant (the mark a join writes and the document pass
 *  reads again). Held by `../module-boundaries.test.ts`. Called by: `extractor/pdf.ts`, `paragraphs/pdf-paragraphs.ts`,
 *  `tables/render/pdf-cell-paragraphs.ts`. */
export {
  CUT_MARK,
  isCutAcrossLines,
  joinCutParagraphs,
  resolveCutHyphens,
  selectHyphenationLanguage,
} from "./cut-word";
