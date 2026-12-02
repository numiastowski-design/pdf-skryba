/** The PDF object lexer and parser: bytes to `PdfValue` (ISO 32000-1 §7.2 lexical conventions, §7.3 objects).
 *  Decides: what a token is and where it ends; a reference (`N G R`) against two plain numbers; where a stream's data
 *  starts and how long it is (`Length` alone decides, §7.3.8.2); every refusal, as a `PdfObjectsRefusal` with a closed
 *  reason. Containers are read with an explicit stack, so depth is a counter checked before each descent, never recursion.
 *  Every scan moves forward only and is bounded by `bounds.ts`.
 *  NOT here: stream decoding, cross-reference tables, object streams, encryption, the content-stream operators (curly
 *  braces and bare operators are refused as syntax), and any repair of a damaged file. */

import { MAX_NAME_BYTES, MAX_NESTING_DEPTH, MAX_STRING_BYTES, MAX_TOKEN_BYTES, MAX_VALUE_NODES } from "./bounds";
import type { PdfDictionary, PdfReference, PdfValue } from "./objects";
import { PdfObjectsRefusal } from "./refusal";

/** Resolves the object number of an indirect `/Length` to its integer value; `undefined` when it cannot. */
export type ResolveLength = (ref: PdfReference) => number | undefined;

export interface ParsedValue {
  readonly value: PdfValue;
  /** Offset just past the value. */
  readonly end: number;
  /** How many NODES this value holds (numbers, names, strings, elements, entries). The caller needs it to bound its
   *  own heap: a nested array counts as ONE operand for it, and as its thousands of nodes here. */
  readonly nodes: number;
}

export interface ParsedObject {
  readonly objectNumber: number;
  readonly generationNumber: number;
  readonly value: PdfValue;
  /** Offset just past `endobj`. */
  readonly end: number;
  /** How many nodes the object holds (see `ParsedValue`). */
  readonly nodes: number;
}

/** Annex C: the largest object number and generation number. */
const MAX_OBJECT_NUMBER = 8_388_607;
const MAX_GENERATION = 65_535;

// TRIED AND LEFT: these bytes (and those of `content.ts`) as a constant enumeration, which the bundle writes as literal
// numbers where a module constant becomes a `var` read at each comparison. Reading the operators of the content streams
// of nine fixture PDFs took 5 to 10 % less, against 4 % between two runs of the same code; reading the same PDFs end
// to end did not move (the lexer is a few percent of a reading), nor did it with EVERY numeric module constant of the
// bundle written as a literal (241 of them). The enumeration also sets every comparison against the lint rule on
// number-to-enumeration comparisons. Not worth its 65 edited lines.
const EOF = -1;
// §7.2.2 Table 1: the white-space characters, by the standard's own abbreviations.
const NUL = 0x00;
const HT = 0x09;
const LF = 0x0a;
const FF = 0x0c;
const CR = 0x0d;
const SP = 0x20;
const PERCENT_SIGN = 0x25;
const LEFT_PARENTHESIS = 0x28;
const RIGHT_PARENTHESIS = 0x29;
const PLUS_SIGN = 0x2b;
const MINUS_SIGN = 0x2d;
const PERIOD = 0x2e;
const SOLIDUS = 0x2f;
const LESS_THAN_SIGN = 0x3c;
const GREATER_THAN_SIGN = 0x3e;
const LEFT_SQUARE_BRACKET = 0x5b;
const REVERSE_SOLIDUS = 0x5c;
const RIGHT_SQUARE_BRACKET = 0x5d;
const LEFT_CURLY_BRACE = 0x7b;
const RIGHT_CURLY_BRACE = 0x7d;
const NUMBER_SIGN = 0x23;

const UNSIGNED_INTEGER = /^\d+$/;
const NUMERIC_CHARACTERS = /^[+\-.\d]+$/;

/** Result of reading one item: the value, or `undefined` for an opener that only pushes a frame; and where to go on. */
interface ReadStep {
  readonly value: PdfValue | undefined;
  readonly end: number;
}

/** A container being read: its items so far and, for a dictionary, the key waiting for its value. */
type ContainerFrame =
  | { readonly kind: "array"; readonly items: PdfValue[] }
  | { readonly kind: "dict"; readonly entries: Map<string, PdfValue>; key: string | undefined };

const refuse = (reason: ConstructorParameters<typeof PdfObjectsRefusal>[0]): never => {
  throw new PdfObjectsRefusal(reason);
};

/** The furthest position read by the indirect object being parsed (`parseIndirectObject`): how far a failed parse went,
 *  so that the document is charged for it. Every byte this file reads goes through `byteAt`. */
let furthestRead = 0;

/** The byte at `position`, or `EOF` past the end. */
const byteAt = (bytes: Uint8Array, position: number): number => {
  if (position > furthestRead) furthestRead = position;
  return position < bytes.length ? (bytes[position] ?? EOF) : EOF;
};

/** §7.2.2 Table 1. */
const isWhiteSpace = (byte: number): boolean =>
  byte === NUL || byte === HT || byte === LF || byte === FF || byte === CR || byte === SP;

/** §7.2.2 Table 2. */
const isDelimiter = (byte: number): boolean =>
  byte === LEFT_PARENTHESIS ||
  byte === RIGHT_PARENTHESIS ||
  byte === LESS_THAN_SIGN ||
  byte === GREATER_THAN_SIGN ||
  byte === LEFT_SQUARE_BRACKET ||
  byte === RIGHT_SQUARE_BRACKET ||
  byte === LEFT_CURLY_BRACE ||
  byte === RIGHT_CURLY_BRACE ||
  byte === SOLIDUS ||
  byte === PERCENT_SIGN;

/** §7.2.2: a regular character is any that is neither white space nor a delimiter. */
const isRegularCharacter = (byte: number): boolean => byte !== EOF && !isWhiteSpace(byte) && !isDelimiter(byte);

/** The value of one hexadecimal digit, or -1 when the byte is not one. */
const hexDigitValue = (byte: number): number => {
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
  if (byte >= 0x41 && byte <= 0x46) return byte - 0x41 + 10;
  if (byte >= 0x61 && byte <= 0x66) return byte - 0x61 + 10;
  return -1;
};

/** The bytes of `[start, end)` as latin1 text, one character per byte. */
const readLatin1 = (bytes: Uint8Array, start: number, end: number): string => {
  let text = "";
  for (let index = start; index < end; index += 1) text += String.fromCharCode(byteAt(bytes, index));
  return text;
};

/** §7.2.3: the position just past a comment whose `%` is at `from` (a comment runs to CR or LF, not included). */
function skipComment(bytes: Uint8Array, from: number): number {
  let position = from + 1;
  while (byteAt(bytes, position) !== EOF && byteAt(bytes, position) !== LF && byteAt(bytes, position) !== CR)
    position += 1;
  return position;
}

/** §7.2.2 white space and §7.2.3 comments. */
function skipSeparators(bytes: Uint8Array, from: number): number {
  let position = from;
  for (;;) {
    const byte = byteAt(bytes, position);
    if (isWhiteSpace(byte)) position += 1;
    else if (byte === PERCENT_SIGN) position = skipComment(bytes, position);
    else return position;
  }
}

/** End of the run of regular characters starting at `from`; a run past `limit` bytes is refused without being scanned further. */
function findRegularRunEnd(bytes: Uint8Array, from: number, limit: number): number {
  let end = from;
  while (isRegularCharacter(byteAt(bytes, end))) {
    end += 1;
    if (end - from > limit) return refuse("token-too-long");
  }
  return end;
}

/** The token at the next non-separator position, for a lookahead: `undefined` when there is none or it is longer than a token may be. */
function peekToken(bytes: Uint8Array, from: number): { readonly text: string; readonly end: number } | undefined {
  const start = skipSeparators(bytes, from);
  if (!isRegularCharacter(byteAt(bytes, start))) return undefined;
  let end = start;
  while (isRegularCharacter(byteAt(bytes, end))) {
    end += 1;
    if (end - start > MAX_TOKEN_BYTES) return undefined;
  }
  return { text: readLatin1(bytes, start, end), end };
}

/** The keyword or number at the next non-separator position; refused when absent, not regular, or too long. */
function readWord(bytes: Uint8Array, from: number): { readonly text: string; readonly end: number } {
  const start = skipSeparators(bytes, from);
  const byte = byteAt(bytes, start);
  if (byte === EOF) return refuse("truncated");
  if (!isRegularCharacter(byte)) return refuse("syntax");
  const end = findRegularRunEnd(bytes, start, MAX_TOKEN_BYTES);
  return { text: readLatin1(bytes, start, end), end };
}

/** Appends one decoded string byte, refused past the string ceiling. */
function pushByte(out: number[], byte: number): void {
  if (out.length >= MAX_STRING_BYTES) refuse("string-too-long");
  out.push(byte);
}

/** Table 3 of §7.3.4.2: the byte of `\n`, `\r`, `\t`, `\b`, `\f`; any other escaped character stands for itself. */
function decodeSimpleEscape(byte: number): number {
  switch (byte) {
    case 0x6e:
      return LF;
    case 0x72:
      return CR;
    case 0x74:
      return HT;
    case 0x62:
      return 0x08;
    case 0x66:
      return FF;
    default:
      return byte;
  }
}

/** Table 3 of §7.3.4.2: `\ddd`, one to three octal digits from `from`, high-order overflow ignored; returns where to go on. */
function readOctalEscape(bytes: Uint8Array, from: number, out: number[]): number {
  let position = from;
  let value = 0;
  while (position - from < 3 && byteAt(bytes, position) >= 0x30 && byteAt(bytes, position) <= 0x37) {
    value = value * 8 + byteAt(bytes, position) - 0x30;
    position += 1;
  }
  pushByte(out, value & 0xff);
  return position;
}

/** One escape of a literal string, `from` being the character after the reverse solidus; returns where to go on. */
function readEscape(bytes: Uint8Array, from: number, out: number[]): number {
  const byte = byteAt(bytes, from);
  if (byte === EOF) return refuse("truncated");
  if (byte === CR) return byteAt(bytes, from + 1) === LF ? from + 2 : from + 1;
  if (byte === LF) return from + 1;
  if (byte >= 0x30 && byte <= 0x37) return readOctalEscape(bytes, from, out);
  pushByte(out, decodeSimpleEscape(byte));
  return from + 1;
}

/** How a byte changes the nesting of balanced parentheses in a literal string: +1, -1 or 0. */
function measureParenthesisDelta(byte: number): number {
  if (byte === LEFT_PARENTHESIS) return 1;
  return byte === RIGHT_PARENTHESIS ? -1 : 0;
}

/** §7.3.4.2; `from` is at the opening parenthesis. Balanced parentheses nest; a bare CR or CRLF reads as LF. */
function readLiteralString(bytes: Uint8Array, from: number): ReadStep {
  const out: number[] = [];
  let depth = 1;
  let position = from + 1;
  while (depth > 0) {
    const byte = byteAt(bytes, position);
    if (byte === EOF) return refuse("truncated");
    position += 1;
    if (byte === REVERSE_SOLIDUS) position = readEscape(bytes, position, out);
    else if (byte === CR) {
      if (byteAt(bytes, position) === LF) position += 1;
      pushByte(out, LF);
    } else {
      depth += measureParenthesisDelta(byte);
      if (depth > 0) pushByte(out, byte);
    }
  }
  return { value: { kind: "string", bytes: Uint8Array.from(out) }, end: position };
}

/** §7.3.4.3; `from` is at the `<`. */
function readHexString(bytes: Uint8Array, from: number): ReadStep {
  const out: number[] = [];
  let position = from + 1;
  let highNibble = -1;
  for (;;) {
    const byte = byteAt(bytes, position);
    if (byte === EOF) return refuse("truncated");
    position += 1;
    if (byte === GREATER_THAN_SIGN) break;
    if (isWhiteSpace(byte)) continue;
    const digit = hexDigitValue(byte);
    if (digit < 0) return refuse("syntax");
    if (highNibble < 0) highNibble = digit;
    else {
      pushByte(out, highNibble * 16 + digit);
      highNibble = -1;
    }
  }
  if (highNibble >= 0) pushByte(out, highNibble * 16);
  return { value: { kind: "string", bytes: Uint8Array.from(out) }, end: position };
}

/** §7.3.5; `from` is at the solidus. The ceiling counts bytes after `#xx` expansion. */
function readName(bytes: Uint8Array, from: number): { readonly name: string; readonly end: number } {
  let position = from + 1;
  let count = 0;
  let name = "";
  while (isRegularCharacter(byteAt(bytes, position))) {
    let byte = byteAt(bytes, position);
    position += 1;
    if (byte === NUMBER_SIGN) {
      const high = hexDigitValue(byteAt(bytes, position));
      const low = hexDigitValue(byteAt(bytes, position + 1));
      byte = high * 16 + low;
      if (high < 0 || low < 0 || byte === 0) return refuse("syntax");
      position += 2;
    }
    count += 1;
    if (count > MAX_NAME_BYTES) return refuse("token-too-long");
    name += String.fromCharCode(byte);
  }
  return { name, end: position };
}

/** §7.3.10: `N G R` after an unsigned integer `N` already read. Once a third token starts with `R` the text is committed to being a
 *  reference, and anything that makes it an invalid one is refused. */
function readReferenceAfter(bytes: Uint8Array, firstText: string, firstEnd: number): ReadStep | undefined {
  const second = peekToken(bytes, firstEnd);
  if (second === undefined || !NUMERIC_CHARACTERS.test(second.text)) return undefined;
  const third = peekToken(bytes, second.end);
  if (third === undefined || !third.text.startsWith("R")) return undefined;
  if (third.text !== "R" || !UNSIGNED_INTEGER.test(second.text)) return refuse("syntax");
  const objectNumber = Number(firstText);
  const generation = Number(second.text);
  if (objectNumber < 1 || objectNumber > MAX_OBJECT_NUMBER || generation > MAX_GENERATION) return refuse("syntax");
  return { value: { kind: "ref", objectNumber: objectNumber, generationNumber: generation }, end: third.end };
}

/** §7.3.3: optional sign, then digits with at most one period, at least one digit. No exponent, no radix (NOTE 1). */
function isNumberSyntax(text: string): boolean {
  let digits = 0;
  let periods = 0;
  for (let index = 0; index < text.length; index += 1) {
    const byte = text.charCodeAt(index);
    if (byte >= 0x30 && byte <= 0x39) digits += 1;
    else if (byte === PERIOD) periods += 1;
    else if (index !== 0 || (byte !== PLUS_SIGN && byte !== MINUS_SIGN)) return false;
  }
  return digits > 0 && periods <= 1;
}

/** §7.3.3 number, or §7.3.10 reference when it is an unsigned integer followed by `G R`. */
function readNumber(bytes: Uint8Array, from: number, allowsReferences: boolean): ReadStep {
  const end = findRegularRunEnd(bytes, from, MAX_TOKEN_BYTES);
  const text = readLatin1(bytes, from, end);
  if (!isNumberSyntax(text)) return refuse("syntax");
  const reference = allowsReferences && UNSIGNED_INTEGER.test(text) ? readReferenceAfter(bytes, text, end) : undefined;
  return reference ?? { value: { kind: "number", value: Number(text) }, end };
}

/** §7.3.2 and §7.3.9: the only bare words a value may be. */
function readKeywordValue(bytes: Uint8Array, from: number): ReadStep {
  const end = findRegularRunEnd(bytes, from, MAX_TOKEN_BYTES);
  switch (readLatin1(bytes, from, end)) {
    case "true":
      return { value: { kind: "bool", value: true }, end };
    case "false":
      return { value: { kind: "bool", value: false }, end };
    case "null":
      return { value: { kind: "null" }, end };
    default:
      return refuse("syntax");
  }
}

/** §7.3.3: the bytes a number may start with. */
const isNumberStart = (byte: number): boolean =>
  (byte >= 0x30 && byte <= 0x39) || byte === PLUS_SIGN || byte === MINUS_SIGN || byte === PERIOD;

/** A value that is not a container opener or closer. */
function readScalar(bytes: Uint8Array, position: number, byte: number, allowsReferences: boolean): ReadStep {
  if (byte === LEFT_PARENTHESIS) return readLiteralString(bytes, position);
  if (byte === LESS_THAN_SIGN) return readHexString(bytes, position);
  if (byte === SOLIDUS) {
    const { name, end } = readName(bytes, position);
    return { value: { kind: "name", value: name }, end };
  }
  if (isNumberStart(byte)) return readNumber(bytes, position, allowsReferences);
  if (isRegularCharacter(byte)) return readKeywordValue(bytes, position);
  return refuse("syntax");
}

/** Pushes a new container, refused past the nesting ceiling. */
function openFrame(stack: ContainerFrame[], frame: ContainerFrame, end: number): ReadStep {
  if (stack.length >= MAX_NESTING_DEPTH) return refuse("nesting-too-deep");
  stack.push(frame);
  return { value: undefined, end };
}

/** The next item where a dictionary expects a KEY: a name, or the closing `>>`. */
function readKeyStep(
  bytes: Uint8Array,
  position: number,
  byte: number,
  top: Extract<ContainerFrame, { kind: "dict" }>,
  stack: ContainerFrame[],
): ReadStep {
  if (byte === SOLIDUS) {
    const { name, end } = readName(bytes, position);
    top.key = name;
    return { value: undefined, end };
  }
  if (byte === GREATER_THAN_SIGN && byteAt(bytes, position + 1) === GREATER_THAN_SIGN) {
    stack.pop();
    return { value: { kind: "dict", entries: top.entries }, end: position + 2 };
  }
  return refuse("syntax");
}

/** The next item where a VALUE is expected (in an array, a dictionary after its key, or at the top). */
function readValueStep(
  bytes: Uint8Array,
  position: number,
  byte: number,
  stack: ContainerFrame[],
  allowsReferences: boolean,
): ReadStep {
  if (byte === LEFT_SQUARE_BRACKET) return openFrame(stack, { kind: "array", items: [] }, position + 1);
  if (byte === LESS_THAN_SIGN && byteAt(bytes, position + 1) === LESS_THAN_SIGN)
    return openFrame(stack, { kind: "dict", entries: new Map(), key: undefined }, position + 2);
  if (byte === RIGHT_SQUARE_BRACKET) {
    const top = stack.at(-1);
    if (top?.kind !== "array") return refuse("syntax");
    stack.pop();
    return { value: { kind: "array", items: top.items }, end: position + 1 };
  }
  return readScalar(bytes, position, byte, allowsReferences);
}

/** Hands a finished value to the container being read; `false` when there is none (the value is the result). */
function attachToContainer(stack: ContainerFrame[], value: PdfValue): boolean {
  const top = stack.at(-1);
  if (top === undefined) return false;
  if (top.kind === "array") {
    top.items.push(value);
    return true;
  }
  if (top.key !== undefined) setDictionaryEntry(top.entries, top.key, value);
  top.key = undefined;
  return true;
}

/** §7.3.9: an entry whose value is null is as if absent. A repeated key keeps the last value, a last null included
 *  (it removes the entry). */
function setDictionaryEntry(entries: Map<string, PdfValue>, key: string, value: PdfValue): void {
  if (value.kind === "null") entries.delete(key);
  else entries.set(key, value);
}

/** Refuses an offset that is not an integer inside the bytes. */
function checkOffset(bytes: Uint8Array, offset: number): void {
  if (!Number.isInteger(offset) || offset < 0) refuse("syntax");
  if (offset > bytes.length) refuse("truncated");
}

function parseValueUnchecked(bytes: Uint8Array, start: number, allowsReferences: boolean): ParsedValue {
  const stack: ContainerFrame[] = [];
  let position = start;
  // The NUMBER of nodes is bounded, not only the depth: one turn of this loop produces at most one value, so counting
  // the turns bounds everything — array elements, dictionary entries, strings (`MAX_VALUE_NODES`).
  let nodes = 0;
  for (;;) {
    nodes += 1;
    if (nodes > MAX_VALUE_NODES) return refuse("value-too-large");
    position = skipSeparators(bytes, position);
    const byte = byteAt(bytes, position);
    if (byte === EOF) return refuse("truncated");
    const top = stack.at(-1);
    const step =
      top?.kind === "dict" && top.key === undefined
        ? readKeyStep(bytes, position, byte, top, stack)
        : readValueStep(bytes, position, byte, stack, allowsReferences);
    position = step.end;
    if (step.value !== undefined && !attachToContainer(stack, step.value))
      return { value: step.value, end: position, nodes };
  }
}

/** Reads the value starting at `offset` (separators before it are skipped). */
export function parseValue(bytes: Uint8Array, offset: number): ParsedValue {
  checkOffset(bytes, offset);
  return parseValueUnchecked(bytes, offset, true);
}

/** The same value, read where §7.8.2 FORBIDS an indirect reference: inside a content stream. The rule `N G R` must be
 *  off there, and this is not a nicety — `1 1 1 RG` (a colour operator) is three numbers followed by a word starting
 *  with `R`, which the reference rule commits to and then refuses, so the first page of many real files would be
 *  refused. A rule is only as safe as what its CALLER guarantees: here the caller guarantees no reference. */
export function parseContentValue(bytes: Uint8Array, offset: number): ParsedValue {
  checkOffset(bytes, offset);
  return parseValueUnchecked(bytes, offset, false);
}

/** §7.3.10: the `N G obj` that opens an indirect object, and where it ends. */
interface ObjectHeader {
  readonly objectNumber: number;
  readonly generation: number;
  readonly end: number;
}

function readObjectHeader(bytes: Uint8Array, offset: number): ObjectHeader {
  const numberWord = readWord(bytes, offset);
  const generationWord = readWord(bytes, numberWord.end);
  const objKeyword = readWord(bytes, generationWord.end);
  if (
    !UNSIGNED_INTEGER.test(numberWord.text) ||
    !UNSIGNED_INTEGER.test(generationWord.text) ||
    objKeyword.text !== "obj"
  )
    return refuse("syntax");
  const objectNumber = Number(numberWord.text);
  const generation = Number(generationWord.text);
  if (objectNumber < 1 || objectNumber > MAX_OBJECT_NUMBER || generation > MAX_GENERATION) return refuse("syntax");
  return { objectNumber, generation, end: objKeyword.end };
}

/** The number `/Length` declares, direct or through the callback; `undefined` when it is neither a number nor a
 *  reference. A reference the callback cannot resolve is refused. */
function resolveDeclaredLength(declared: PdfValue | undefined, resolveLength: ResolveLength): number | undefined {
  if (declared?.kind === "number") return declared.value;
  if (declared?.kind !== "ref") return undefined;
  const length = resolveLength(declared);
  if (length === undefined) return refuse("length-unresolved");
  return length;
}

/** Table 5 and §7.3.8.2: the integer `/Length`, direct or through the callback; never larger than the bytes left. */
function readStreamLength(dict: PdfDictionary, resolveLength: ResolveLength, available: number): number {
  const length = resolveDeclaredLength(dict.get("Length"), resolveLength);
  if (length === undefined || !Number.isInteger(length) || length < 0 || length > available)
    return refuse("stream-length");
  return length;
}

/** §7.3.8.1: the keyword `stream` is followed by CR LF or LF, never CR alone. Returns the first data byte. */
function findStreamDataStart(bytes: Uint8Array, afterKeyword: number): number {
  const byte = byteAt(bytes, afterKeyword);
  if (byte === EOF) return refuse("truncated");
  if (byte === LF) return afterKeyword + 1;
  if (byte === CR && byteAt(bytes, afterKeyword + 1) === LF) return afterKeyword + 2;
  return refuse("syntax");
}

const ENDSTREAM = [0x65, 0x6e, 0x64, 0x73, 0x74, 0x72, 0x65, 0x61, 0x6d];

/** Offset just past `endstream`, found right after the data and at most one end-of-line marker; otherwise `stream-end`. */
function findEndstreamEnd(bytes: Uint8Array, dataEnd: number): number {
  let position = dataEnd;
  if (byteAt(bytes, position) === CR) position += 1;
  if (byteAt(bytes, position) === LF) position += 1;
  for (let index = 0; index < ENDSTREAM.length; index += 1) {
    if (byteAt(bytes, position + index) !== ENDSTREAM[index]) return refuse("stream-end");
  }
  const end = position + ENDSTREAM.length;
  return isRegularCharacter(byteAt(bytes, end)) ? refuse("stream-end") : end;
}

/** Offset just past the `endobj` keyword at `from`; anything else is refused. */
function expectEndobj(bytes: Uint8Array, from: number): number {
  const word = readWord(bytes, from);
  return word.text === "endobj" ? word.end : refuse("syntax");
}

function readObjectBody(bytes: Uint8Array, header: ObjectHeader, resolveLength: ResolveLength): ParsedObject {
  const parsed = parseValueUnchecked(bytes, header.end, true);
  const word = readWord(bytes, parsed.end);
  const { objectNumber, generation } = header;
  if (word.text === "endobj")
    return {
      objectNumber: objectNumber,
      generationNumber: generation,
      value: parsed.value,
      end: word.end,
      nodes: parsed.nodes,
    };
  if (word.text !== "stream" || parsed.value.kind !== "dict") return refuse("syntax");
  const start = findStreamDataStart(bytes, word.end);
  const length = readStreamLength(parsed.value.entries, resolveLength, bytes.length - start);
  const end = expectEndobj(bytes, findEndstreamEnd(bytes, start + length));
  return {
    objectNumber: objectNumber,
    generationNumber: generation,
    value: { kind: "stream", dictionary: parsed.value.entries, start, length },
    end,
    nodes: parsed.nodes,
  };
}

/** Reads `N G obj <value> endobj` (or a stream) at `offset`. A refusal raised while reading the body carries the object number;
 *  a refusal raised by `resolveLength` passes through unchanged.
 *  A parse that FAILS gives `failedScan` the bytes IT read before failing — its own, never those of the `/Length`
 *  object `resolveLength` read elsewhere (that read is charged by its own parse): what the caller charges the document
 *  for a failed parse (`document.ts#objectAtOffset`), whether the refusal is its own or one passed through. */
export function parseIndirectObject(
  bytes: Uint8Array,
  offset: number,
  resolveLength: ResolveLength,
  failedScan: (count: number) => void = () => undefined,
): ParsedObject {
  checkOffset(bytes, offset);
  let callbackError: unknown;
  const guardedResolveLength: ResolveLength = (ref) => {
    // The length's own object is read elsewhere in the file: the high-water mark of THIS parse is put back after it.
    const mark = furthestRead;
    try {
      return resolveLength(ref);
    } catch (error) {
      callbackError = error;
      throw error;
    } finally {
      furthestRead = mark;
    }
  };
  const outer = furthestRead;
  furthestRead = offset;
  let objectNumber: number | undefined;
  try {
    const header = readObjectHeader(bytes, offset);
    objectNumber = header.objectNumber;
    return readObjectBody(bytes, header, guardedResolveLength);
  } catch (error) {
    if (!(error instanceof PdfObjectsRefusal)) throw error;
    const scanned = Math.min(furthestRead, bytes.length) - offset + 1;
    // Restored BEFORE the charge: the caller's charge may itself refuse, and the mark must not leak out of this parse.
    furthestRead = outer;
    failedScan(scanned);
    if (error === callbackError) throw error;
    throw error.objectNumber === undefined && objectNumber !== undefined
      ? new PdfObjectsRefusal(error.reason, objectNumber)
      : error;
  } finally {
    furthestRead = outer;
  }
}
