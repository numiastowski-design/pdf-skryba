/** What the glyph walk asks of a page's fonts, by resource name (`glyph-positions.ts#readGlyphs`), answered from the
 *  page's font objects (`pdf-font-objects.ts`): the glyph-space scale of a Type 3, the symbol table, how high the glyphs
 *  reach. Pure. */

import type { FontScaleOf, FontTopOf, SymbolFontOf } from "./glyph-positions";
import { declaredSymbolTable, type FontFacts } from "./pdf-symbol-verdict";

export interface PageFontReaders {
  readonly fontScaleOf: FontScaleOf;
  readonly symbolFontOf: SymbolFontOf;
  readonly fontTopOf: FontTopOf;
}

/** The glyph-space scale of a Type 3 font (`FontMatrix[0]`, read from our font object), `undefined` for any other
 *  font. */
function fontScaleOf(font: FontFacts | undefined): number | undefined {
  if (font?.isType3Font !== true) return undefined;
  const scale = font.fontMatrix?.[0];
  return typeof scale === "number" && Number.isFinite(scale) && scale !== 0 ? scale : undefined;
}

/** The readers of a page whose fonts are `fonts`. A font that cannot be read has no symbol table (ignorance, never a
 *  verdict). */
export const pageFontReaders = (fonts: ReadonlyMap<string, FontFacts>): PageFontReaders => ({
  fontScaleOf: (name) => fontScaleOf(fonts.get(name)),
  symbolFontOf: (name) => declaredSymbolTable(fonts.get(name)),
  fontTopOf: (name) => fonts.get(name)?.glyphTop,
});
