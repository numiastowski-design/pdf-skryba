/** The PREDEFINED CMaps a composite font may name in `/Encoding` (ISO 32000-1 §9.7.5.2, Table 118) — and the only
 *  family whose text we can read WITHOUT embedding a single table.
 *  Decides: that `UniXXX-UCS2-[HV]` is read by IDENTITY for the text, that the code → CID table is held for two
 *  collections only, and that no other predefined CMap is read at all.
 *
 *  THE FACT THAT DECIDES: in Adobe's published CMap resources, a `UniXXX-UCS2-[HV]` CMap has the codespace
 *  `0x0000–0xD7FF & 0xE000–0xFFFF` — the Basic Multilingual Plane minus the surrogate block. The CODE there is thus
 *  the Unicode code point itself, on two fixed bytes, and its destination is a CID of the collection (Adobe-CNS1,
 *  Adobe-GB1, Adobe-Japan1, Adobe-Korea1).
 *  Consequence: for the TEXT, we need nothing — the code is read as is. For the ADVANCE, the CID is needed, which only
 *  Adobe's table gives: we hold two of them (`./cns-cmap-data.ts`, `./jis-cmap-data.ts`), so those two collections
 *  have their exact advance; any other keeps the `/DW` default of the font (§9.7.4.3).
 *
 *  WHY THIS FAMILY AND NOT THE OTHERS:
 *  - the `UTF16` variants (which replace the UCS2 ones) carry in their codespace a FOUR-byte range,
 *    `<D800DC00> <DBFFDFFF>`: a character outside the BMP is ONE four-byte code there, where a two-byte split would make
 *    two (`splitUnicodeCodes` splits them; `findUnicodeCodeForm` names the shape);
 *  - the legacy encodings (`90ms-RKSJ-H`, `B5pc-H`, `GBK-EUC-H`, `ETen-B5-H`…) are MIXED-byte and their code says
 *    nothing about the character: the real code → CID table is needed, then CID → Unicode through the `Adobe-XXX-UCS2`
 *    CMap of the collection. That is data to embed, and it is not held.
 *  THE BIAS CHOSEN: we return the CODE the producer wrote, where a reader that goes to the CID and back through the
 *  collection's `Adobe-XXX-UCS2` CMap returns what Adobe says of the GLYPH. The two disagree on a few punctuation marks
 *  (`|` U+007C against `¦` U+00A6, `–` U+2013 against `‒` U+2012), never on a letter. The declared code is what an
 *  author typed, hence what a search will look for, and reading the glyph would need tables we do not embed.
 *  NOT here: reading a `/ToUnicode` CMap (`./to-unicode.ts`), the text of a code (`./font-text.ts`), the advances
 *  (`./widths.ts`), the splitting of a painted string into codes (`extractor/pdf-glyph-source.ts`). */

import { CNS_RANGE_FIRST_CID, CNS_RANGE_FIRST_CODE, CNS_RANGE_LAST_CODE } from "./cns-cmap-data";
import { JIS_RANGE_FIRST_CID, JIS_RANGE_FIRST_CODE, JIS_RANGE_LAST_CODE } from "./jis-cmap-data";

/** The SHAPE of the codes of a CMap whose code is Unicode — it decides the splitting.
 *  - `"ucs2"`: two FIXED bytes. The codespace is `0x0000–0xD7FF & 0xE000–0xFFFF`, so there is never
 *    a surrogate pair, hence never a longer code.
 *  - `"utf16"`: two bytes, FOUR for a surrogate pair. The codespace carries three ranges —
 *    `<0000> <D7FF>`, `<D800DC00> <DBFFDFFF>`, `<E000> <FFFF>` — and that is the only thing that distinguishes these CMaps
 *    from the UCS2 ones they replace. A character outside the BMP is ONE four-byte code there, not two of two. */
export type UnicodeCodeForm = "ucs2" | "utf16";

/** The four Adobe CJK collections. `UniJIS-UCS2-HW-[HV]` is the half-width variant of Japanese: its code
 *  remains a Unicode code point, only the drawn shapes change. */
const UCS2_PREDEFINED = /^Uni(?:CNS|GB|JIS|KS)-UCS2-(?:HW-)?[HV]$/u;
const UTF16_PREDEFINED = /^Uni(?:CNS|GB|JIS|KS)-UTF16-[HV]$/u;

/** The shape of this predefined CMap's codes, or `undefined` when we cannot read it. */
export function findUnicodeCodeForm(encoding: string): UnicodeCodeForm | undefined {
  if (UCS2_PREDEFINED.test(encoding)) return "ucs2";
  if (UTF16_PREDEFINED.test(encoding)) return "utf16";
  return undefined;
}

/** Is the code of this predefined CMap the Unicode code point itself? */
export const hasUnicodeScalarCodes = (encoding: string): boolean => findUnicodeCodeForm(encoding) !== undefined;

/** THE COLLECTIONS whose code → CID table we hold: Adobe-CNS1 (`./cns-cmap-data.ts`) and Adobe-Japan1
 *  (`./jis-cmap-data.ts`). `-V` shares the horizontal table: a vertical CMap changes the WRITING mode and the vertical
 *  metrics, never the code → CID mapping. */
const HELD_UCS2 = /^Uni(CNS|JIS)-UCS2-[HV]$/u;

/** One collection's code → CID ranges, as three parallel columns. */
interface CidRanges {
  readonly first: Uint16Array;
  readonly last: Uint16Array;
  readonly cid: Uint16Array;
  /** The highest CID the collection holds. A `/W` entry above it is DEAD: no code of this CMap can ask for it. */
  readonly highest: number;
}

/** What a held CMap answers: the CID of a code, and the last CID of its collection. */
export interface CidTable {
  readonly mapCodeToCid: (code: number) => number | undefined;
  readonly highest: number;
}

/** The three base64 columns of each collection. What is LAZY is the DECODING: the typed arrays are built on first use
 *  and kept for the process's life, so a document without such a font never builds them. The base64 strings themselves
 *  are static imports, parsed with the module whether or not they are used. */
const COLUMNS: Readonly<Record<string, readonly [string, string, string]>> = {
  CNS: [CNS_RANGE_FIRST_CODE, CNS_RANGE_LAST_CODE, CNS_RANGE_FIRST_CID],
  JIS: [JIS_RANGE_FIRST_CODE, JIS_RANGE_LAST_CODE, JIS_RANGE_FIRST_CID],
};

const decodedRanges = new Map<string, CidRanges>();

/** A base64 column, as sixteen-bit values. The pairs are read LITTLE-ENDIAN BY HAND, never through the buffer: a
 *  `Uint16Array` over the bytes takes the HOST's byte order, so a column written on one host and read on another
 *  would agree only by coincidence — and no test can catch it, since both run on the same host. Decoded byte by byte
 *  rather than through the string iterator of `Uint8Array.from`, which allocates a one-character string per byte. */
const decodeColumn = (base64: string): Uint16Array => {
  const text = atob(base64);
  const values = new Uint16Array(text.length >> 1);
  for (let index = 0; index < values.length; index++)
    values[index] = text.charCodeAt(index * 2) | (text.charCodeAt(index * 2 + 1) << 8);
  return values;
};

/** The ranges of one collection, decoded on first use and kept. */
function readRanges(collection: string): CidRanges {
  const known = decodedRanges.get(collection);
  if (known !== undefined) return known;
  const [first, last, cid] = COLUMNS[collection]!;
  const columns = { first: decodeColumn(first), last: decodeColumn(last), cid: decodeColumn(cid) };
  let highest = 0;
  for (let index = 0; index < columns.first.length; index++)
    highest = Math.max(highest, columns.cid[index]! + (columns.last[index]! - columns.first[index]!));
  const built: CidRanges = { ...columns, highest };
  decodedRanges.set(collection, built);
  return built;
}

/** The code → CID reader of this predefined CMap, or `undefined` when we hold no table for it. ONE function for the
 *  two questions — « do we hold it? » and « what is this code's CID? » — because the caller must ask the first BEFORE
 *  paying for the second: reading `/W` costs entries on the document's font-table budget, and spending them for a
 *  collection whose CID we can never compute would refuse real documents (`font-tables-too-many`). Asking once also
 *  keeps the name match and the collection lookup OUT of the per-glyph path.
 *  WHY A CID MATTERS, and it is not the text: `/W` is indexed by CID (§9.7.4.3), so without this table the advance of
 *  every glyph of such a font falls back on `/DW`, one uniform width, and words visibly drift apart or together.
 *  The ranges are sorted and disjoint (Adobe's own file, checked at generation), so a binary search answers in
 *  O(log n); a code outside every range gives `undefined`.
 *  ⚠️ The `notdefrange` of the resource (`<0000>–<001F>` → CID 1) is NOT held: those are the C0 controls, which are
 *  never published, so they keep the `/DW` fallback. */
export function findCidTable(encoding: string): CidTable | undefined {
  const held = HELD_UCS2.exec(encoding);
  if (held === null) return undefined;
  const ranges = readRanges(held[1]!);
  return { mapCodeToCid: (code) => findCid(ranges, code), highest: ranges.highest };
}

/** The CID of a code: a binary search over the sorted, disjoint ranges; `undefined` outside every range. */
function findCid({ first, last, cid }: CidRanges, code: number): number | undefined {
  let low = 0;
  let high = first.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (code < first[middle]!) high = middle - 1;
    else if (code > last[middle]!) low = middle + 1;
    else return cid[middle]! + (code - first[middle]!);
  }
  return undefined;
}

/** The codes of a painted string, according to the shape of the CMap.
 *  THE VARIABLE SPLITTING OF UTF16 IS HERE, and nowhere else: a HIGH surrogate opens a four-byte code, which then
 *  equals `(high << 16) | low`. A high surrogate at the end of the string, or followed by something other than a low
 *  one, stays a two-byte code: the file is then malformed, and `./font-text.ts` will abstain on this code rather than
 *  invent the missing half. */
export function splitUnicodeCodes(bytes: Uint8Array, form: UnicodeCodeForm): number[] {
  const codes: number[] = [];
  for (let position = 0; position + 1 < bytes.length; position += 2) {
    const unit = (bytes[position] as number) * 256 + (bytes[position + 1] as number);
    const isHigh = unit >= 0xd800 && unit <= 0xdbff;
    if (form === "utf16" && isHigh && position + 3 < bytes.length) {
      const low = (bytes[position + 2] as number) * 256 + (bytes[position + 3] as number);
      if (low >= 0xdc00 && low <= 0xdfff) {
        codes.push(unit * 0x10000 + low);
        position += 2;
        continue;
      }
    }
    codes.push(unit);
  }
  // A lone byte at the end of the string: the file is malformed for a two-byte CMap. It is kept as a code, so that the
  // NUMBER of glyphs stays that of the painted bytes; the text, for its part, will abstain.
  if (bytes.length % 2 !== 0) codes.push(bytes[bytes.length - 1] as number);
  return codes;
}

/** The text of a code of this family: the code IS the character, and a four-byte code is a pair. */
export function decodeUnicodeCode(code: number): string | undefined {
  if (code > 0xffff) {
    const high = Math.floor(code / 0x10000);
    const low = code % 0x10000;
    return String.fromCharCode(high, low);
  }
  // A U+0000 or an isolated surrogate is not a character: abstention, as everywhere else.
  return code > 0 && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCharCode(code) : "";
}
