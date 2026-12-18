/** FAMILY « DOUBLE-STRUCK LETTER »: a glyph whose font declares a double-struck letter (ℂ ℕ ℤ ℝ 𝕌 …) is published as
 *  that letter when the font's embedded program maps the same code point to the very glyph painted; otherwise as its
 *  plain letter (C N Z R U), as before 17/12/2026. Owner's decision, 17/12/2026: « two readings must agree, else keep the
 *  plain letter ».
 *  No threshold: the condition is an equality of two glyph ids.
 *  Measured on all 194 fixture PDFs (17/12/2026, poppler's text): one file holds double-struck letters,
 *  51-Programme-Terminale-Maths (13: ℂ 3, 𝕌 4, ℤ 4, ℕ 1, ℝ 1), all in « Cambria Math », Type0 Identity-H, both readings
 *  agree on each; no other file has any, nor any other `<font>` compatibility character.
 *  Decides: the condition and the decision of this family. NOT here: reading the two facts (`../double-struck.ts`).
 *  Called by: `../double-struck.ts#confirmDoubleStruck`. */

/** The two readings of one glyph that declares a double-struck letter. */
export interface DoubleStruckFacts {
  /** The glyph id the code paints (code = CID = glyph id, `../double-struck.ts`). */
  readonly paintedGlyph: number;
  /** The glyph id the program's own Unicode cmap gives the declared code point; `undefined` when it gives none or the
   *  program cannot be read. */
  readonly programGlyph: number | undefined;
}

export interface DoubleStruckSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** Words of the page that must be published with their double-struck letter. */
  readonly words: string;
  readonly date: string;
  readonly why: string;
}

export const DOUBLE_STRUCK_LETTER = {
  name: "double-struck letter",
  applies: (facts: DoubleStruckFacts): boolean => facts.programGlyph === facts.paintedGlyph,
  decision: "the double-struck letter",
  specimens: [
    {
      file: "pdf/51-Programme-Terminale-Maths-Word2010.pdf",
      page: 6,
      words: "Ensemble ℂ des nombres complexes",
      date: "2026-12-17",
      why: "published « Ensemble C »: ℂ (ToUnicode U+2102, cmap U+2102 → glyph 1319 = CID 1319) folded by NFKC",
    },
    {
      file: "pdf/51-Programme-Terminale-Maths-Word2010.pdf",
      page: 6,
      words: "Stabilité de 𝕌 par produit",
      date: "2026-12-17",
      why: "published « U »: 𝕌 (ToUnicode U+1D54C, cmap (3,10) U+1D54C → glyph 2428 = CID 2428)",
    },
    {
      file: "pdf/51-Programme-Terminale-Maths-Word2010.pdf",
      page: 9,
      words: "élément de ℤ par un élément de ℕ*",
      date: "2026-12-17",
      why: "published « Z » and « N* »: the sets of integers read as letters",
    },
  ] satisfies readonly DoubleStruckSpecimen[],
} as const;
