/** What TEXT a character code of ONE font paints — the whole Unicode layer behind a single function (ISO 32000-1
 *  §9.10.2 for the order below, §9.6.6 for the encodings, §9.10.3 for `/ToUnicode`).
 *  Decides: THE ORDER, which is the order §9.10.2 gives — `/ToUnicode` first, because it is the font's own
 *  statement about its text; then the glyph NAME its encoding gives, read through Adobe's list; and nothing at
 *  all otherwise, which is an ABSTENTION (`undefined`), never an invented character. A composite font without
 *  `/ToUnicode` falls in that last case: its codes are glyph numbers, and only its font program's charstrings —
 *  the encrypted portion, which we do not read — could say what they paint.
 *  One narrow exception reads a font program: a simple Type 1 font that declares no encoding has its built-in one read
 *  from the program's CLEARTEXT portion (`./type1-encoding.ts`). Nothing else of a program is read, and no glyph
 *  outline ever is.
 *  NOT here: the data (`./glyph-data.ts`), the CMap reading (`./to-unicode.ts`), the name rules (`./names.ts`),
 *  the widths, the positions. */

import type { PdfDictionary, PdfStream, PdfValue } from "../pdf-objects/objects";
import { encodingNames, textOfGlyphName, type Differences } from "./names";
import { readBuiltInType1Encoding } from "./type1-encoding";
import { decodeUnicodeCode, findUnicodeCodeForm } from "./predefined-cmaps";
import { chargeTableEntries, type TableBudget } from "./table-budget";
import { readToUnicode, type ToUnicode } from "./to-unicode";
import { confirmDoubleStruck } from "./double-struck";
import { PdfObjectsRefusal } from "../pdf-objects/refusal";

/** What this layer needs of a document: two lookups and the bytes of a stream. */
export interface FontReader {
  resolve(value: PdfValue | undefined): PdfValue | undefined;
  resolveDictionary(value: PdfValue | undefined): PdfDictionary | undefined;
  readStreamBytes(stream: PdfStream): Uint8Array;
}

/** The name a value holds, or `undefined` for anything else. */
const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

/** §9.8.2 Table 123, flag bit 3 (Symbolic) unless bit 6 (Nonsymbolic) is also set, as real descriptors do. */
function isSymbolic(reader: FontReader, font: PdfDictionary): boolean {
  const descendants = reader.resolve(font.get("DescendantFonts"));
  const descendant = descendants?.kind === "array" ? reader.resolveDictionary(descendants.items[0]) : undefined;
  const descriptor = reader.resolveDictionary((descendant ?? font).get("FontDescriptor"));
  const flags = reader.resolve(descriptor?.get("Flags"));
  if (flags?.kind !== "number") return false;
  return (flags.value & 4) !== 0 && (flags.value & 32) === 0;
}

/** §9.6.6.1 Table 114: `/Differences` is a flat array of `code name name …`, one run per number. */
function readDifferences(reader: FontReader, encoding: PdfDictionary | undefined): Differences[] | undefined {
  const array = reader.resolve(encoding?.get("Differences"));
  if (array?.kind !== "array") return undefined;
  const runs: Differences[] = [];
  let names: string[] = [];
  let code = 0;
  for (const item of array.items) {
    const value = reader.resolve(item);
    if (value?.kind === "number") {
      if (names.length > 0) runs.push({ code, names });
      code = value.value;
      names = [];
    } else if (value?.kind === "name") {
      names.push(value.value);
    }
  }
  if (names.length > 0) runs.push({ code, names });
  return runs;
}

/** The encoding a simple Type 1 font's own PROGRAM declares, read from its cleartext portion only
 *  (`./type1-encoding.ts`). Asked for ONLY when the font declares no encoding of its own, so a file that states its
 *  encoding is never second-guessed.
 *  Limits, written: `/FontFile` only — a TrueType program (`/FontFile2`) and a CFF one (`/FontFile3`) are other
 *  formats, unread; and the program is decoded once per FONT, not once per object, so a document naming the same
 *  program from many fonts decodes it many times (nothing is retained beyond 256 names). */
function readProgramEncoding(reader: FontReader, font: PdfDictionary): readonly string[] | undefined {
  const subtype = readName(reader.resolve(font.get("Subtype")));
  if (subtype !== "Type1" && subtype !== "MMType1") return undefined;
  const descriptor = reader.resolveDictionary(font.get("FontDescriptor"));
  const fontFile = reader.resolve(descriptor?.get("FontFile"));
  if (fontFile?.kind !== "stream") return undefined;
  try {
    return readBuiltInType1Encoding(reader.readStreamBytes(fontFile));
  } catch (error) {
    // A stream OUR reader refuses to decode says nothing, and the abstention stands: never a guessed encoding.
    // Anything else is a defect, and is not turned into the standard encoding, which can INVENT letters: it leaves the
    // font, whose caller drops its glyphs. Losing words visibly rather than inventing them silently.
    if (error instanceof PdfObjectsRefusal) return undefined;
    throw error;
  }
}

/** §9.6.6: the encoding of a simple font, read ONCE for everyone — the text of a code (`readFontText`) and its advance
 *  (`./widths.ts`) must name the SAME glyph. Two separate readings of `/Encoding` diverge: one that ignored the
 *  `/BaseEncoding` of an encoding dictionary would give a non-embedded Helvetica WinAnsi text and Standard advances,
 *  "é" (0xE9) the advance of `Oslash`, and shift the whole line.
 *  `builtIn` is the built-in encoding of a standard font when it has one (Symbol, ZapfDingbats). */
export function readEncodingChoice(
  reader: FontReader,
  font: PdfDictionary,
  builtIn?: string,
): Parameters<typeof encodingNames>[0] {
  const encoding = reader.resolve(font.get("Encoding"));
  const encodingDict = encoding?.kind === "dict" ? encoding.entries : undefined;
  const named = readName(encoding) ?? readName(reader.resolve(encodingDict?.get("BaseEncoding")));
  const base = named ?? builtIn;
  const builtInTable = base === undefined ? readProgramEncoding(reader, font) : undefined;
  return {
    base,
    differences: readDifferences(reader, encodingDict),
    symbolic: isSymbolic(reader, font),
    ...(builtInTable === undefined ? {} : { builtInTable }),
  };
}

/** The `/ToUnicode` tables already read for a document, by OBJECT — the key is the offset of the first data byte of
 *  the stream, which identifies the object without `PdfStream` carrying its number.
 *  WHY BY OBJECT: read per font DICTIONARY, five hundred fonts naming the same sixty-byte object —
 *  `beginbfrange <0000><FFFF><0041>` — would retain five hundred tables of 65 536 entries, gigabytes for a 60 KB file
 *  whose document budget sees only 500 × 60 bytes. `undefined` in the table memoises a CMap we refused, so as not to
 *  re-read it for every font. */
export type FontTextMemo = Map<number, ToUnicode | undefined>;

/** The `/ToUnicode` table of a font, or `undefined` when it has none or it cannot be read. */
function readFontToUnicode(
  reader: FontReader,
  font: PdfDictionary,
  memo: FontTextMemo | undefined,
  budget: TableBudget | undefined,
): ToUnicode | undefined {
  const stream = reader.resolve(font.get("ToUnicode"));
  if (stream?.kind !== "stream") return undefined;
  if (memo?.has(stream.start) === true) return memo.get(stream.start);
  let table: ToUnicode | undefined;
  try {
    table = readToUnicode(reader.readStreamBytes(stream));
  } catch (error) {
    // A CMap OUR reader refuses (`to-unicode`, an undecodable stream) says nothing; the encoding may still answer.
    // Anything else is a defect and leaves the font, as `readProgramEncoding` does: the encoding's letters would be a
    // guess for a font that declared its own text.
    if (!(error instanceof PdfObjectsRefusal)) throw error;
    table = undefined;
  }
  // Charged when the table is made, once per OBJECT (the memo answers the others): a table is kept for the whole document.
  if (table !== undefined) chargeTableEntries(budget, table.text.size + table.rejected.size);
  memo?.set(stream.start, table);
  return table;
}

/** What this font's `/ToUnicode` DECLARES for a code where `readFontText` refuses to publish — the surrogate of an emoji,
 *  which a NEIGHBOURING code completes. `undefined` everywhere else.
 *  `extractor/pdf-glyph-source.ts`, the only one to see the sequence of painted codes, pairs these surrogates. It is not
 *  a second reading of the CMap: it is the SAME table, whose refused part is exposed. */
export function readFontDeclaredText(
  reader: FontReader,
  font: PdfDictionary,
  memo?: FontTextMemo,
  budget?: TableBudget,
): (code: number) => string | undefined {
  const toUnicode = readFontToUnicode(reader, font, memo, budget);
  return (code) => toUnicode?.rejected.get(code);
}

/** The text each code of a composite font paints: its `/ToUnicode` first, then the code itself when its predefined
 *  CMap has the code point as its code.
 *  A PREDEFINED `UniXXX-UCS2-[HV]` CMAP HAS THE CODE POINT ITSELF AS ITS CODE: its codespace is the BMP minus the
 *  surrogates, so the code reads as is, with no embedded table (`./predefined-cmaps.ts`).
 *  THE ORDER OF §9.10.2 IS KEPT: `/ToUnicode` first — it is the font's statement about its text —, identity next. */
function readCompositeFontText(
  reader: FontReader,
  font: PdfDictionary,
  toUnicode: ToUnicode | undefined,
): (code: number) => string | undefined {
  const encoding = readName(reader.resolve(font.get("Encoding")));
  const codeForm = encoding === undefined ? undefined : findUnicodeCodeForm(encoding);
  return (code) => {
    const mapped = toUnicode?.text.get(code);
    if (mapped !== undefined) return mapped;
    if (codeForm === undefined) return undefined;
    return decodeUnicodeCode(code);
  };
}

/** The text each code of a simple font paints: its `/ToUnicode` first, then the glyph name its encoding gives. */
function readSimpleFontText(
  reader: FontReader,
  font: PdfDictionary,
  toUnicode: ToUnicode | undefined,
): (code: number) => string | undefined {
  const names = encodingNames(readEncodingChoice(reader, font));
  return (code) => {
    const mapped = toUnicode?.text.get(code);
    if (mapped !== undefined) return mapped;
    const name = code >= 0 && code < 256 ? (names[code] as string) : "";
    return textOfGlyphName(name);
  };
}

/** The text each code of this font paints. Read once per font; the function it returns is pure.
 *  `memo` shares the `/ToUnicode` tables between the fonts of one document; without it, each font re-reads and
 *  retains its own (see `FontTextMemo`). */
export function readFontText(
  reader: FontReader,
  font: PdfDictionary,
  memo?: FontTextMemo,
  budget?: TableBudget,
): (code: number) => string | undefined {
  const toUnicode = readFontToUnicode(reader, font, memo, budget);
  const isComposite = readName(reader.resolve(font.get("Subtype"))) === "Type0";
  const textOf = isComposite
    ? readCompositeFontText(reader, font, toUnicode)
    : readSimpleFontText(reader, font, toUnicode);
  // A double-struck letter is kept only if the font program agrees (`./double-struck.ts`), else it is its plain letter.
  return confirmDoubleStruck(reader, font, textOf);
}
