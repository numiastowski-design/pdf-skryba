/** The FONT OBJECTS of a page, read by OUR reader from the font's DICTIONARY (ISO 32000-1 §9.6 simple fonts, §9.6.5
 *  Type 3, §9.7 composite fonts, §9.8 font descriptor): what the rest of the extractor reads of a font, and not one more.
 *  Decides: the italic of a font (`classifyItalic`); nothing of what is done with it.
 *  NO FONT PROGRAM IS READ: every field is a dictionary entry. `/BaseFont` gives the name, `/Subtype /Type3` the type,
 *  `/FontMatrix` the matrix, the absence of `/FontFile`, `/FontFile2` and `/FontFile3` in the descriptor says the file is
 *  missing, `/FontWeight`, `/Flags` and `/ItalicAngle` the weight and the italic, with the name as a fallback.
 *  NOT here: the bold rule (`extractor/font-weight.ts#classifyFontWeight`), the scale of a Type 3 and the detection of
 *  Symbol (`extractor/pdf-source.ts`), the text and the advance (`pdf-fonts/`), the "scope + name" key of a font
 *  (`extractor/pdf-font-bridge.ts`). */

import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfValue } from "./pdf-objects/objects";
import { classifyFontWeight, type FontWeight } from "./font-weight";
import { standardFontOf } from "./pdf-fonts/names";

/** What the extractor reads from a font object, and nothing else. Everything but the weight is optional: describing
 *  less means depending on less. */
export interface FontFacts {
  /** The weight according to OUR reading (`classifyFontWeight`): the descriptor's `/FontWeight` first, then the name (ISO 32000-1
   *  Table 122: 100 to 900; without it, the standard leaves the weight to the name). `bold` and `unknown` only, never
   *  "normal" on a mute name: that is not the same thing as "not bold". */
  readonly weight: FontWeight;
  /** Italic according to OUR reading (`classifyItalic`): the descriptor's `/Flags` bit 7 or `/ItalicAngle`, then the name
   *  (Italic, Oblique). `undefined` on a mute name without a descriptor: not the same thing as upright. */
  readonly italic?: boolean;
  readonly name?: string;
  readonly missingFile?: boolean;
  readonly isType3Font?: boolean;
  readonly fontMatrix?: readonly number[] | undefined;
  /** How high above the baseline the font's glyphs reach, in em: the top of the descriptor's `/FontBBox` (§9.8.1, « the
   *  smallest rectangle enclosing the shape that would result if all of the glyphs of the font were placed with their
   *  origins coincident »), read in thousandths. Not for a Type 3 (its box is in glyph space). */
  readonly glyphTop?: number;
}

/** A `/FontBBox` top below half an em is taken for a broken box (`[0 0 0 0]` is common), never for a font: no
 *  alphabet's capitals stand under half an em. Above one em, one em: the box of a glyph never grows past what it was
 *  before this reading, so that this reading only ever hides MORE of what lies outside a clip, never less. */
const GLYPH_TOP_FLOOR_EM = 0.5;

/** The top of a font's `/FontBBox`, in em, between half an em and one; `undefined` when the box says nothing usable. */
function readGlyphTop(doc: PdfObjectsDocument, descriptor: PdfDictionary | undefined): number | undefined {
  const box = doc.resolve(descriptor?.get("FontBBox"));
  if (box?.kind !== "array" || box.items.length !== 4) return undefined;
  const top = doc.resolve(box.items[3]);
  if (top?.kind !== "number" || !Number.isFinite(top.value)) return undefined;
  const em = top.value / 1000;
  return em < GLYPH_TOP_FLOOR_EM ? undefined : Math.min(em, 1);
}

/** The value of a name; `undefined` for anything else. */
const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

/** §9.8.1: the font program is embedded by one of these three descriptor keys, never elsewhere. */
const FONT_FILE_KEYS = ["FontFile", "FontFile2", "FontFile3"] as const;

/** A font's descriptor, that of its descendant for a Type0 (§9.7.4: it is the one that carries it). */
function readFontDescriptor(doc: PdfObjectsDocument, font: PdfDictionary): PdfDictionary | undefined {
  const descendants = doc.resolve(font.get("DescendantFonts"));
  const descendant = descendants?.kind === "array" ? doc.resolveDictionary(descendants.items[0]) : undefined;
  return doc.resolveDictionary((descendant ?? font).get("FontDescriptor"));
}

/** §9.6.5: a Type 3's font matrix, six numbers, returned as is. */
function readFontMatrix(doc: PdfObjectsDocument, font: PdfDictionary): readonly number[] | undefined {
  const matrix = doc.resolve(font.get("FontMatrix"));
  if (matrix?.kind !== "array") return undefined;
  const numbers = matrix.items
    .map((item) => doc.resolve(item))
    .map((item) => (item?.kind === "number" ? item.value : Number.NaN));
  return numbers.length === 6 && numbers.every((value) => Number.isFinite(value)) ? numbers : undefined;
}

/** ITALIC, FROM OUR DICTIONARY — explicit in the PDF three times over. Order:
 *  the descriptor's `/Flags` bit 7 (value 64, ISO 32000-1 Table 123 « Italic »), its `/ItalicAngle` when not zero
 *  (Table 122), then the `/BaseFont` name (Italic, Oblique). A base font of the standard (Table 9) with none of these is
 *  upright: a fact. Any other mute name stays `undefined`, never « upright ». */
export function classifyItalic(
  flags: number | undefined,
  italicAngle: number | undefined,
  name: string | undefined,
): boolean | undefined {
  if (flags !== undefined && Number.isFinite(flags) && (flags & 64) !== 0) return true;
  if (italicAngle !== undefined && Number.isFinite(italicAngle) && italicAngle !== 0) return true;
  if (name === undefined) return undefined;
  if (/italic|oblique/iu.test(name)) return true;
  return standardFontOf(name) !== undefined || flags !== undefined ? false : undefined;
}

const glyphTopOf = (glyphTop: number | undefined): { glyphTop?: number } =>
  glyphTop === undefined ? {} : { glyphTop };

/** The font object of a font dictionary. */
export function readFontFacts(doc: PdfObjectsDocument, font: PdfDictionary): FontFacts {
  const baseFont = readName(doc.resolve(font.get("BaseFont")));
  const isType3 = readName(doc.resolve(font.get("Subtype"))) === "Type3";
  const descriptor = readFontDescriptor(doc, font);
  const isEmbedded =
    descriptor !== undefined && FONT_FILE_KEYS.some((key) => doc.resolve(descriptor.get(key)) !== undefined);
  const weightValue = doc.resolve(descriptor?.get("FontWeight"));
  const readDescriptorNumber = (key: string): number | undefined => {
    const value = doc.resolve(descriptor?.get(key));
    return value?.kind === "number" ? value.value : undefined;
  };
  const italic = classifyItalic(readDescriptorNumber("Flags"), readDescriptorNumber("ItalicAngle"), baseFont);
  return {
    weight: classifyFontWeight(weightValue?.kind === "number" ? weightValue.value : undefined, baseFont),
    ...(italic === undefined ? {} : { italic }),
    ...(baseFont === undefined ? {} : { name: baseFont }),
    missingFile: !isEmbedded,
    isType3Font: isType3,
    ...(isType3 ? { fontMatrix: readFontMatrix(doc, font) } : {}),
    ...glyphTopOf(isType3 ? undefined : readGlyphTop(doc, descriptor)),
  };
}
