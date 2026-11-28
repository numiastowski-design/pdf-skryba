/** The "Symbol font" verdict of a page's font, read from the font DICTIONARY (`/BaseFont`, ISO 32000-1 §9.6.2).
 *  Decides: that a font is Symbol when its `/BaseFont` says so (subset and style included), and nothing else.
 *  The verdict is a pure function of the dictionary: it reads no font program.
 *  NOT here: the translation of private-use points (`symbolFontText` of `doc-ir`), the name bridge (`./pdf-font-bridge.ts`), the
 *  font objects (`./pdf-font-objects.ts`), and the boundary that chooses (`./pdf-source.ts`). */

import { isSymbolFont } from "doc-ir/internal";
import type { OurFontObject } from "./pdf-font-objects";

export type { OurFontObject };

/** True when our dictionary says the font is the Symbol font. A font without `/BaseFont` is not
 *  Symbol: it is ignorance, and so nothing is translated from it. */
export function symbolVerdictOf(font: OurFontObject | undefined): boolean {
  return isSymbolFont(font?.name);
}
