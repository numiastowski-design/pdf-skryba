/** The symbol-font verdict of a page's font, read from the font DICTIONARY (`/BaseFont`, ISO 32000-1 §9.6.2).
 *  Decides: that a font is Symbol, or Wingdings (12/12/2026), when its `/BaseFont` says so (subset and style included),
 *  and which table then translates a glyph's text. The verdict is a pure function of the dictionary: it reads no font program.
 *  Written limit (17/12/2026): a SUBSET Wingdings 2 without `/ToUnicode` says nothing of what it draws.
 *  `49-GrandSoissons-RPQS-Eau-2021-PDFium.pdf` p4 paints the two ☐ of « Existence d'un schéma directeur » as code 1 of
 *  « PXJBNL+Wingdings2 » (WinAnsi, `/FirstChar` 1): its program has one glyph, `uniF001`, and the subsetter renumbered
 *  it, so neither the code nor the cmap (U+F001) is the Wingdings 2 code; only the outline (a hollow square) would
 *  tell, and no outline is read. The glyph publishes nothing, nothing is invented. The other boxes of p4 and p23 are
 *  drawn as paths (77-unit `re`), not glyphs: out of this reading.
 *  NOT here: the tables themselves (`symbolFontText`, `wingdingsFontText` of `doc-ir`), the name bridge (`./pdf-font-bridge.ts`), the
 *  font objects (`./pdf-font-objects.ts`), and the boundary that chooses (`./pdf-source.ts`). */

import { isSymbolFont, isWingdingsFont, symbolFontText, wingdingsFontText } from "doc-ir/internal";
import type { FontFacts } from "./pdf-font-objects";

export type { FontFacts };

/** True when our dictionary says the font is the Symbol font. A font without `/BaseFont` is not
 *  Symbol: it is ignorance, and so nothing is translated from it. */
export function isDeclaredSymbolFont(font: FontFacts | undefined): boolean {
  return isSymbolFont(font?.name);
}

/** Which symbol table translates the text of this font, by its `/BaseFont`: Symbol, Wingdings (12/12/2026), or none. */
export type SymbolTable = "symbol" | "wingdings";

export function declaredSymbolTable(font: FontFacts | undefined): SymbolTable | undefined {
  if (isSymbolFont(font?.name)) return "symbol";
  return isWingdingsFont(font?.name) ? "wingdings" : undefined;
}

/** A glyph's Unicode text, translated by its font's symbol table if it has one (`doc-ir`). */
export function symbolTableText(unicode: string, table: SymbolTable | undefined): string {
  if (table === "symbol") return symbolFontText(unicode);
  return table === "wingdings" ? wingdingsFontText(unicode) : unicode;
}
