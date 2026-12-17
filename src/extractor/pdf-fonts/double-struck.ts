/** Double-struck letters (ℂ ℕ ℤ 𝕌 …): published as drawn only when TWO readings agree, else as their plain letter
 *  (decision of 17/12/2026, family `./families/double-struck-letter.ts`).
 *  The two readings: the font's text for the code (`/ToUnicode`, §9.10.3) and the embedded TrueType program's own
 *  `cmap` (`./truetype-cmap.ts`), which must map the same code point to the very glyph the code paints. A double-struck
 *  letter carries a meaning its plain letter does not (ℂ the set of complex numbers, C a letter), so it is kept; but a
 *  font may also declare it wrongly, so one reading is not enough.
 *  Decides: the set of double-struck code points; that the published text's NFKC (which folds them, Unicode `<font>`
 *  decompositions) leaves them alone; and that an unconfirmed one is folded at the font, where the glyph is known.
 *  Where a glyph id is known: a Type0 font whose encoding is `Identity-H`/`Identity-V` (code = CID) over a
 *  `CIDFontType2` whose `/CIDToGIDMap` is `Identity` or absent (CID = glyph id, §9.7.4.2) with a `/FontFile2`. Any
 *  other font abstains: a simple font, a CFF program, a `/CIDToGIDMap` stream (written limits, 17/12/2026: no fixture
 *  has them with a double-struck letter).
 *  Tried and set aside: deciding by the font NAME (« Cambria Math », TeX's « MSBM »): a list of names guesses where the
 *  program can be read; and TeX's MSBM declares « C » for its ℂ, a case no reading here recovers (the plain letter stays).
 *  NOT here: the text layer's order (`./font-text.ts`), the cmap reading (`./truetype-cmap.ts`). */

import type { PdfDictionary, PdfStream, PdfValue } from "../pdf-objects/objects";
import { PdfObjectsRefusal } from "../pdf-objects/refusal";
import { DOUBLE_STRUCK_LETTER } from "./families/double-struck-letter";
import { readTrueTypeCmap, type CmapLookup } from "./truetype-cmap";

/** What this reading needs of a document (the same shape as `./font-text.ts#FontReader`). */
interface ProgramReader {
  resolve(value: PdfValue | undefined): PdfValue | undefined;
  resolveDictionary(value: PdfValue | undefined): PdfDictionary | undefined;
  readStreamBytes(stream: PdfStream): Uint8Array;
}

/** Double-struck code points: the Letterlike Symbols ones (ℂ ℍ ℕ ℙ ℚ ℝ ℤ, ℼ–⅀, ⅅ–ⅉ), the Mathematical Alphanumeric
 *  double-struck capitals and small letters (U+1D538–U+1D56B) and digits (U+1D7D8–U+1D7E1). */
const DOUBLE_STRUCK =
  /[\u2102\u210D\u2115\u2119\u211A\u211D\u2124\u213C-\u2140\u2145-\u2149\u{1D538}-\u{1D56B}\u{1D7D8}-\u{1D7E1}]/u;
const DOUBLE_STRUCK_RUNS = new RegExp(DOUBLE_STRUCK.source, "gu");

export const hasDoubleStruck = (text: string): boolean => DOUBLE_STRUCK.test(text);

/** Every double-struck letter of `text` replaced by its plain letter (its NFKC). */
export const foldDoubleStruck = (text: string): string =>
  text.replace(DOUBLE_STRUCK_RUNS, (letter) => letter.normalize("NFKC"));

/** The NFKC of the published text (ligatures, widths, compatibility forms), double-struck letters kept: the font layer
 *  has already folded those that two readings did not confirm. */
export function normalizeKeepingDoubleStruck(text: string): string {
  if (!hasDoubleStruck(text)) return text.normalize("NFKC");
  let out = "";
  let from = 0;
  for (const match of text.matchAll(DOUBLE_STRUCK_RUNS)) {
    out += text.slice(from, match.index).normalize("NFKC") + match[0];
    from = match.index + match[0].length;
  }
  return out + text.slice(from).normalize("NFKC");
}

const readName = (reader: ProgramReader, value: PdfValue | undefined): string | undefined => {
  const resolved = reader.resolve(value);
  return resolved?.kind === "name" ? resolved.value : undefined;
};

/** The cmap of a Type0 font's TrueType program when its codes ARE its glyph ids, else `undefined` (abstention). */
function readIdentityProgramCmap(reader: ProgramReader, font: PdfDictionary): CmapLookup | undefined {
  const encoding = readName(reader, font.get("Encoding"));
  if (encoding !== "Identity-H" && encoding !== "Identity-V") return undefined;
  const descendants = reader.resolve(font.get("DescendantFonts"));
  const cidFont = descendants?.kind === "array" ? reader.resolveDictionary(descendants.items[0]) : undefined;
  if (cidFont === undefined || readName(reader, cidFont.get("Subtype")) !== "CIDFontType2") return undefined;
  const toGid = reader.resolve(cidFont.get("CIDToGIDMap"));
  if (toGid !== undefined && !(toGid.kind === "name" && toGid.value === "Identity")) return undefined;
  const program = reader.resolve(reader.resolveDictionary(cidFont.get("FontDescriptor"))?.get("FontFile2"));
  if (program?.kind !== "stream") return undefined;
  try {
    return readTrueTypeCmap(reader.readStreamBytes(program));
  } catch (error) {
    // A stream OUR reader refuses says nothing: the letters are folded, as without a program.
    if (error instanceof PdfObjectsRefusal) return undefined;
    throw error;
  }
}

/** The text of a code, its double-struck letters kept only when the program's cmap maps each of them to the glyph the
 *  code paints. The program is read once per font, and only if one of its codes declares a double-struck letter; each
 *  code is read once, its answer kept for every glyph that paints it (17/12/2026: it was read again per painted glyph). */
export function confirmDoubleStruck(
  reader: ProgramReader,
  font: PdfDictionary,
  textOf: (code: number) => string | undefined,
): (code: number) => string | undefined {
  let cmap: CmapLookup | undefined | null = null;
  const known = new Map<number, string | undefined>();
  const read = (code: number): string | undefined => {
    const text = textOf(code);
    if (text === undefined || !hasDoubleStruck(text)) return text;
    if (cmap === null) cmap = readIdentityProgramCmap(reader, font);
    const lookup = cmap;
    const confirmed =
      lookup !== undefined &&
      [...text].every(
        (letter) =>
          !hasDoubleStruck(letter) ||
          DOUBLE_STRUCK_LETTER.applies({ paintedGlyph: code, programGlyph: lookup(letter.codePointAt(0)!) }),
      );
    return confirmed ? text : foldDoubleStruck(text);
  };
  return (code) => {
    if (known.has(code)) return known.get(code);
    const text = read(code);
    known.set(code, text);
    return text;
  };
}
