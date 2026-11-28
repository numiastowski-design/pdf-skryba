/** The `/ToUnicode` CMap of a font: what TEXT each character code paints (ISO 32000-1 §9.10.3, and §9.7.5-9.7.6 for
 *  a CMap's syntax).
 *  Decides: that a `bfrange` with a plain destination increments its LAST UTF-16 unit across the range (§9.10.3) and
 *  that one with an array takes one destination per code; that a destination is UTF-16BE, so a surrogate pair is the
 *  ONE character it spells; and every refusal — a block that never ends, a pair that is not two hexadecimal strings, a
 *  range read backwards, an array shorter than its range, a code wider than four bytes, or more codes than the ceiling
 *  allows.
 *  WHY IT EXISTS: `/ToUnicode` is the AUTHORITATIVE answer to "what does this code mean" (§9.10.2); glyph names answer
 *  only where it is absent.
 *  NOT here: the glyph names and their table (`./names.ts`), the widths, the font programs.
 *
 *  ITS OWN SCANNER, like `pdf-objects/xref.ts`: a CMap is PostScript, not PDF syntax. What this clause needs of it is
 *  three shapes — a hexadecimal string, an array of them, and a keyword — and a small scanner reads exactly that.
 *  Borrowing the content-stream reader would cap the operands at 64 and refuse a real `bfchar` block. */

import { PdfObjectsRefusal } from "../pdf-objects/refusal";
import { MAX_CMAP_TOKEN_BYTES, MAX_TOUNICODE_ENTRIES, MAX_TOUNICODE_PLACED, MAX_TOUNICODE_UNITS } from "./bounds";
import { isRealCharacter } from "./names";

const LESS_THAN_SIGN = 0x3c;
const GREATER_THAN_SIGN = 0x3e;
const LEFT_SQUARE_BRACKET = 0x5b;
const RIGHT_SQUARE_BRACKET = 0x5d;

/** §7.2.2 Table 1. */
const isWhiteSpace = (byte: number): boolean =>
  byte === 0x20 || byte === 0x0a || byte === 0x0d || byte === 0x09 || byte === 0x0c || byte === 0x00;

const refuse = (): never => {
  throw new PdfObjectsRefusal("to-unicode");
};

/** §7.3.4.3: the bytes of a hexadecimal string, and where it ends. §9.7.6.2 caps a code at four bytes, and a
 *  destination is capped by its own ceiling (`MAX_TOUNICODE_UNITS`). */
function readHexString(data: Uint8Array, from: number): { readonly bytes: number[]; readonly end: number } | undefined {
  if (data[from] !== LESS_THAN_SIGN) return undefined;
  const bytes: number[] = [];
  let highNibble = -1;
  for (let position = from + 1; position < data.length; position += 1) {
    const byte = data[position] as number;
    if (byte === GREATER_THAN_SIGN) {
      if (highNibble >= 0) bytes.push(highNibble * 16);
      return { bytes, end: position + 1 };
    }
    if (isWhiteSpace(byte)) continue;
    highNibble = takeNibble(bytes, highNibble, byte);
  }
  return refuse();
}

/** One hexadecimal digit of a string: it either becomes the pending high nibble (returned) or completes a byte
 *  (pushed, and -1 returned). */
function takeNibble(bytes: number[], highNibble: number, byte: number): number {
  const digit = hexDigitValue(byte);
  if (digit < 0) return refuse();
  if (highNibble < 0) return digit;
  bytes.push(highNibble * 16 + digit);
  if (bytes.length > MAX_TOUNICODE_UNITS * 2) return refuse();
  return -1;
}

/** The value of one hexadecimal digit, or -1 when the byte is not one. */
const hexDigitValue = (byte: number): number => {
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
  if (byte >= 0x41 && byte <= 0x46) return byte - 0x41 + 10;
  if (byte >= 0x61 && byte <= 0x66) return byte - 0x61 + 10;
  return -1;
};

/** The next token: a hexadecimal string, an array of them, a keyword, or nothing left. */
type CMapToken =
  | { readonly kind: "hex"; readonly bytes: readonly number[]; readonly end: number }
  | { readonly kind: "array"; readonly items: readonly (readonly number[])[]; readonly end: number }
  | { readonly kind: "word"; readonly text: string; readonly end: number }
  | { readonly kind: "end" };

/** The first position at or after `from` that is not white space. */
function skipWhiteSpace(data: Uint8Array, from: number): number {
  let position = from;
  while (position < data.length && isWhiteSpace(data[position] as number)) position += 1;
  return position;
}

/** The array token whose `[` is at `start`: hexadecimal strings up to the closing `]`. */
function readArrayToken(data: Uint8Array, start: number): CMapToken {
  const items: number[][] = [];
  let position = start + 1;
  for (;;) {
    position = skipWhiteSpace(data, position);
    if (position >= data.length) return refuse();
    if (data[position] === RIGHT_SQUARE_BRACKET) return { kind: "array", items, end: position + 1 };
    const hex = readHexString(data, position) ?? refuse();
    items.push(hex.bytes);
    if (items.length > MAX_TOUNICODE_ENTRIES) return refuse();
    position = hex.end;
  }
}

/** The keyword token starting at `start`. */
function readWordToken(data: Uint8Array, start: number): CMapToken {
  let end = start;
  while (
    end < data.length &&
    !isWhiteSpace(data[end] as number) &&
    data[end] !== LESS_THAN_SIGN &&
    data[end] !== LEFT_SQUARE_BRACKET
  ) {
    end += 1;
    // Capped like the other scanners of the reader (`MAX_CMAP_TOKEN_BYTES`): without it, binary bytes arriving here
    // cost a copy and a string the size of the whole stream.
    if (end - start > MAX_CMAP_TOKEN_BYTES) return refuse();
  }
  if (end === start) end += 1; // a byte that is nothing of the above: skipped as one token
  return { kind: "word", text: Buffer.from(data.subarray(start, end)).toString("latin1"), end };
}

/** The token at the next non-white-space position. */
function readToken(data: Uint8Array, from: number): CMapToken {
  const start = skipWhiteSpace(data, from);
  if (start >= data.length) return { kind: "end" };

  // `<<` opens a DICTIONARY, not a hexadecimal string: the header of every CMap carries one
  // (`/CIDSystemInfo << /Registry (Adobe) … >>`), and reading it as hexadecimal would refuse everything.
  if (data[start] === LESS_THAN_SIGN && data[start + 1] === LESS_THAN_SIGN)
    return { kind: "word", text: "<<", end: start + 2 };
  if (data[start] === GREATER_THAN_SIGN && data[start + 1] === GREATER_THAN_SIGN)
    return { kind: "word", text: ">>", end: start + 2 };
  if (data[start] === LESS_THAN_SIGN) {
    const hex = readHexString(data, start) ?? refuse();
    return { kind: "hex", bytes: hex.bytes, end: hex.end };
  }
  if (data[start] === LEFT_SQUARE_BRACKET) return readArrayToken(data, start);
  return readWordToken(data, start);
}

/** A character code, big-endian on at most four bytes (§9.7.6.2). */
function readCode(bytes: readonly number[]): number {
  if (bytes.length === 0 || bytes.length > 4) return refuse();
  let value = 0;
  for (const byte of bytes) value = value * 256 + byte;
  return value;
}

/** §9.10.3: the UTF-16 UNITS of a destination. An odd length is a one-byte destination, which real producers write
 *  for Latin. */
function toUtf16Units(bytes: readonly number[]): number[] {
  if (bytes.length % 2 !== 0) return [...bytes];
  const units: number[] = [];
  for (let index = 0; index < bytes.length; index += 2)
    units.push((bytes[index] as number) * 256 + (bytes[index + 1] as number));
  return units;
}

/** The text of a destination SHIFTED by `step` (§9.10.3: a range increments the LAST unit).
 *  THE SHIFT IS DONE ON THE UNITS, AND THE FILTER APPLIES TO THE FINAL VALUE: shifting the text of the first code
 *  instead would lose a whole range whose first code is refused — `<0000> <00ff> <0000>`, which real exports write,
 *  would leave its 256 codes empty. */
function shiftDestination(units: readonly number[], step: number): Declared {
  if (units.length === 0) return { text: "", raw: "" };
  if (units.length > MAX_TOUNICODE_UNITS) return refuse();
  const shifted = [...units];
  const last = shifted.length - 1;
  shifted[last] = ((shifted[last] as number) + step) & 0xffff;
  // THE SAME CRITERION AS THE GLYPH NAMES: `names.ts` refuses U+0000 and the isolated surrogates, and a `/ToUnicode`
  // that says `<0000>` or `<D835>` must not carry a NUL or an invalid character to the page — its answer TAKES
  // PRECEDENCE over the glyph name that could have answered. Two files that decide the same thing decide it the same way.
  const raw = String.fromCharCode(...shifted);
  return isWellFormed(shifted) ? { text: raw, raw } : { text: "", raw };
}

/** The text of a destination, without shift — the form used by `bfchar` and the array variant. */
const readDestination = (bytes: readonly number[]): Declared => shiftDestination(toUtf16Units(bytes), 0);

/** §9.10.3: a destination is UTF-16BE, so every high surrogate must be FOLLOWED by a low one. Judged on the pairing,
 *  not on the length: `<0041D800>` or `<D800D800>` would otherwise emit invalid UTF-16 to the page. A COMPLETE pair
 *  remains legitimate: it spells a real character.
 *  ⚠️ WRITTEN LIMIT, NOT FIXED HERE: a producer can write the UTF-16 UNITS as CIDs, so that an emoji occupies TWO
 *  consecutive painted codes (`0xD83D` then `0xDC00`), and its identity CMap gives each an isolated surrogate. Both are
 *  rejected here, taken alone; pairing them needs the sequence of painted codes, which `extractor/pdf-glyph-source.ts`
 *  sees and this module does not (see `Placing.rejected`). */
function isWellFormed(units: readonly number[]): boolean {
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index] as number;
    const isHigh = unit >= 0xd800 && unit <= 0xdbff;
    const isLow = unit >= 0xdc00 && unit <= 0xdfff;
    if (isHigh) {
      const next = units[index + 1];
      if (next === undefined || next < 0xdc00 || next > 0xdfff) return false;
      index += 1; // the low surrogate belongs to this pair and is not judged alone
      continue;
    }
    // A low surrogate met outside a pair is isolated; otherwise, the criterion common to both files.
    if (isLow || !isRealCharacter(unit)) return false;
  }
  return true;
}

/** §9.10.3: the `code destination` pairs of a `bfchar` block, up to `endbfchar`; returns where it ends. */
function readBfChar(data: Uint8Array, from: number, state: Placing): number {
  let position = from;
  for (;;) {
    const first = readToken(data, position);
    if (first.kind === "end") return refuse();
    if (first.kind === "word") return first.text === "endbfchar" ? first.end : refuse();
    if (first.kind !== "hex") return refuse();
    const second = readToken(data, first.end);
    if (second.kind !== "hex") return refuse();
    placeCode(state, readCode(first.bytes), readDestination(second.bytes));
    position = second.end;
  }
}

/** §9.10.3: the `low high destination` triples of a `bfrange` block, up to `endbfrange`; returns where it ends. */
function readBfRange(data: Uint8Array, from: number, state: Placing): number {
  let position = from;
  for (;;) {
    const low = readToken(data, position);
    if (low.kind === "end") return refuse();
    if (low.kind === "word") return low.text === "endbfrange" ? low.end : refuse();
    if (low.kind !== "hex") return refuse();
    const high = readToken(data, low.end);
    if (high.kind !== "hex") return refuse();
    const destination = readToken(data, high.end);

    const first = readCode(low.bytes);
    const last = readCode(high.bytes);
    if (last < first || last - first + 1 > MAX_TOUNICODE_ENTRIES) return refuse();

    position = placeRange(state, destination, first, last);
  }
}

/** Places the codes `first..last` from a range's destination (an array: one text per code; a hexadecimal string:
 *  shifted per code) and returns where the destination ends. */
function placeRange(state: Placing, destination: CMapToken, first: number, last: number): number {
  if (destination.kind === "array") {
    if (destination.items.length < last - first + 1) return refuse();
    for (let code = first; code <= last; code += 1)
      placeCode(state, code, readDestination(destination.items[code - first] as readonly number[]));
    return destination.end;
  }
  if (destination.kind !== "hex") return refuse();
  // The units once for the whole range, then the shift and the filter code by code.
  const units = toUtf16Units(destination.bytes);
  for (let code = first; code <= last; code += 1) placeCode(state, code, shiftDestination(units, code - first));
  return destination.end;
}

/** What a destination is worth: the text we PUBLISH, and what the file DECLARES. The two differ only when the filter
 *  refused (a U+0000, an isolated surrogate). */
interface Declared {
  readonly text: string;
  readonly raw: string;
}

/** The tables being filled, and the work spent on them. */
interface Placing {
  readonly into: Map<number, string>;
  /** WHAT THE FILE DECLARES WHERE WE REFUSE TO PUBLISH IT. A producer can write the UTF-16 units as CIDs: an emoji then
   *  occupies two neighbouring painted codes, each carrying an isolated surrogate that the filter rightly rejects,
   *  taken alone. `extractor/pdf-glyph-source.ts` PAIRS them, because only it sees the sequence of painted codes.
   *  Small by construction — only a refused code enters here — and bounded by the same budget as the rest. */
  readonly rejected: Map<number, string>;
  /** THE WORK IS BOUNDED, not only the table: the per-range ceiling does not bound the NUMBER of ranges, and
   *  `<0000> <FFFF> <0041>` fits in twenty bytes and places 65 536 codes. This counts the codes PLACED, redefinitions
   *  included, against `MAX_TOUNICODE_PLACED`. */
  placed: number;
}

/** Maps one code to its destination, refused past either ceiling. */
function placeCode(state: Placing, code: number, declared: Declared): void {
  state.placed += 1;
  if (state.placed > MAX_TOUNICODE_PLACED) refuse();
  if (state.into.size >= MAX_TOUNICODE_ENTRIES && !state.into.has(code)) refuse();
  state.into.set(code, declared.text);
  if (declared.text === "" && declared.raw !== "") state.rejected.set(code, declared.raw);
}

/** What a `/ToUnicode` CMap says: the publishable text of each code, and what it DECLARES where we refuse to
 *  publish. A CMap that maps nothing yields two empty tables, which is not an error: a font may
 *  carry a `/ToUnicode` that says nothing useful. */
export interface ToUnicode {
  readonly text: ReadonlyMap<number, string>;
  readonly rejected: ReadonlyMap<number, string>;
}

export function readToUnicode(data: Uint8Array): ToUnicode {
  const state: Placing = { into: new Map<number, string>(), rejected: new Map<number, string>(), placed: 0 };
  let position = 0;
  while (position < data.length) {
    const token = readToken(data, position);
    if (token.kind === "end") break;
    if (token.kind !== "word") {
      position = token.end;
      continue;
    }
    if (token.text === "beginbfchar") position = readBfChar(data, token.end, state);
    else if (token.text === "beginbfrange") position = readBfRange(data, token.end, state);
    else position = token.end;
  }
  return { text: state.into, rejected: state.rejected };
}
