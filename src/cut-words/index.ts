/** The cut-words module, its ONE entry (11/12/2026): whether the paper cut a word across two lines and what becomes of
 *  its hyphen (`./cut-word.ts`), whether the layout broke an ADDRESS across two lines (`./cut-address.ts`), and where a cut is legal in a word of a language (`./hyphenation.ts`, Knuth-Liang over
 *  the hyph-utf8 tables, `./hyphenation-fr.ts` and `./hyphenation-en.ts`). Each threshold stays beside its code, so
 *  there is no `rules.ts`. The cut mark never leaves it: a join calls `markCutWord`, the document pass resolves the
 *  mark (11/12/2026; it was handed out as a constant). Held by `../module-boundaries.test.ts`. Called by: `extractor/pdf.ts`, `paragraphs/pdf-paragraphs.ts`,
 *  `tables/render/pdf-cell-paragraphs.ts`. */
export {
  isCutAcrossLines,
  joinCutParagraphs,
  joinsWithoutSpace,
  markCutWord,
  resolveCutHyphens,
  selectHyphenationLanguage,
} from "./cut-word";
export { isAddressCutAcrossLines } from "./cut-address";
