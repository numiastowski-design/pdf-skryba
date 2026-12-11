/** The bytes a PDF stream really carries, and the objects a stream can hold (ISO 32000-1 §7.4 filters, §7.4.4.4
 *  the PNG predictors, §7.5.7 object streams).
 *  Decides: which filters we implement — `FlateDecode`, `LZWDecode`, `ASCIIHexDecode`, `ASCII85Decode` and
 *  `RunLengthDecode` — and that every other one is REFUSED rather than passed through silently; that a
 *  `DecodeParms` is read as a dictionary OR as an array parallel to `/Filter` (Table 5); how a PNG predictor is undone
 *  (by `unfilterPngRows`, the one implementation, so two readers cannot drift); and what an object stream holds,
 *  member by member, read lazily at the offset its pair gives.
 *  NOT here: where a stream IS (`xref.ts`, `parse.ts`), decryption (`extractor/pdf-decrypt.ts`), image data
 *  (`extractor/pdf-embedded-images.ts` keeps image bytes raw on purpose), the page tree. */

import { inflateSync } from "node:zlib";

import { unfilterPngRows } from "doc-ir/internal";
import { MAX_DECODED_STREAM_BYTES, MAX_FILTER_CHAIN, MAX_OBJECT_STREAM_MEMBERS } from "./bounds";
import type { PdfDictionary, PdfStream, PdfValue } from "./objects";
import { parseValue } from "./parse";
import { PdfObjectsRefusal } from "./refusal";

/** The one decoder the readers pass around, so a caller can hand its own. */
export type DecodeStream = (bytes: Uint8Array, stream: PdfStream) => Uint8Array;

const FLATE_DECODE = "FlateDecode";
const LZW_DECODE = "LZWDecode";

/** §7.4.4.4: the filters that take a predictor — Flate and LZW, under their names and the abbreviations of §8.9.7
 *  Table 94 (`Fl`, `LZW`), so that a single `/DecodeParms` dictionary on `[/A85 /Fl]` keeps its predictor. */
const isPredictorFilter = (filter: string): boolean =>
  filter === FLATE_DECODE || filter === "Fl" || filter === LZW_DECODE || filter === "LZW";

/** The buffer, grown (by doubling) to hold `needed` more bytes — or the output ceiling refused before a single
 *  byte is allocated. */
function growBuffer(buffer: Uint8Array, length: number, needed: number): Uint8Array {
  if (length + needed > MAX_DECODED_STREAM_BYTES) throw new PdfObjectsRefusal("stream-too-large");
  if (length + needed <= buffer.length) return buffer;
  let nextLength = buffer.length;
  while (nextLength < length + needed) nextLength *= 2;
  const bigger = new Uint8Array(Math.min(nextLength, MAX_DECODED_STREAM_BYTES));
  bigger.set(buffer.subarray(0, length));
  return bigger;
}

/** A growing byte buffer: bytes pushed one by one or by run, then read back whole. */
interface ByteSink {
  readonly push: (byte: number) => void;
  readonly pushAll: (source: Uint8Array, from: number, count: number) => void;
  readonly size: () => number;
  readonly bytes: () => Uint8Array;
}

/** A growing byte buffer, and the one place the output ceiling bites.
 *  WHY NOT A `number[]`: an array of numbers costs EIGHT heap bytes per decoded byte, so the 64 MB ceiling would be
 *  paid with hundreds of megabytes of heap before refusing — a memory crash on a small runtime, not the named
 *  refusal. Here, one byte costs one byte, and the ceiling is checked BEFORE each growth. */
function createByteSink(): ByteSink {
  let buffer: Uint8Array = new Uint8Array(1024);
  let length = 0;
  const ensureRoom = (needed: number): void => {
    buffer = growBuffer(buffer, length, needed);
  };
  return {
    push: (byte) => {
      ensureRoom(1);
      buffer[length] = byte;
      length += 1;
    },
    pushAll: (source, from, count) => {
      ensureRoom(count);
      buffer.set(source.subarray(from, from + count), length);
      length += count;
    },
    size: () => length,
    bytes: () => buffer.slice(0, length),
  };
}

/** §7.4.2: pairs of hexadecimal digits, white space ignored, `>` ends the data; an odd last digit is padded. */
function decodeAsciiHex(raw: Uint8Array): Uint8Array {
  const out = createByteSink();
  let highNibble = -1;
  for (const byte of raw) {
    if (byte === 0x3e) break;
    if (isWhiteSpace(byte)) continue;
    const digit = hexDigitValue(byte);
    if (digit < 0) throw new PdfObjectsRefusal("stream-decode");
    if (highNibble < 0) highNibble = digit;
    else {
      out.push(highNibble * 16 + digit);
      highNibble = -1;
    }
  }
  if (highNibble >= 0) out.push(highNibble * 16);
  return out.bytes();
}

/** §7.4.3: one group of five base-85 digits turned into four bytes — a short last group is padded with the
 *  highest digit and gives `count - 1` bytes. */
function flushAscii85Group(group: number[], count: number, out: ByteSink): void {
  while (group.length < 5) group.push(84);
  let value = 0;
  for (const digit of group) value = value * 85 + digit;
  if (value > 0xffffffff) throw new PdfObjectsRefusal("stream-decode");
  const groupBytes = [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
  for (let index = 0; index < count - 1; index += 1) out.push(groupBytes[index] as number);
  group.length = 0;
}

/** §7.4.3: one byte of the data — `z` stands for four zero bytes, and a fifth digit closes the group. */
function readAscii85Byte(byte: number, group: number[], out: ByteSink): void {
  if (byte === 0x7a && group.length === 0) {
    for (let index = 0; index < 4; index += 1) out.push(0);
    return;
  }
  if (byte < 0x21 || byte > 0x75) throw new PdfObjectsRefusal("stream-decode");
  group.push(byte - 0x21);
  if (group.length === 5) flushAscii85Group(group, 5, out);
}

/** §7.4.3: groups of five characters of base 85, `z` for four zero bytes, `~>` ends the data. */
function decodeAscii85(raw: Uint8Array): Uint8Array {
  const out = createByteSink();
  const group: number[] = [];

  for (const byte of raw) {
    if (isWhiteSpace(byte)) continue;
    if (byte === 0x7e) break; // `~>`
    readAscii85Byte(byte, group, out);
  }
  // A lone character cannot encode anything: a final group is at least two (§7.4.3).
  if (group.length === 1) throw new PdfObjectsRefusal("stream-decode");
  if (group.length > 1) flushAscii85Group(group, group.length, out);
  return out.bytes();
}

/** §7.4.5: the literal bytes a length under 128 announces, copied as they are. */
function copyLiteralRun(raw: Uint8Array, from: number, count: number, out: ByteSink): void {
  if (from + count > raw.length) throw new PdfObjectsRefusal("stream-decode");
  out.pushAll(raw, from, count);
}

/** §7.4.5: a length byte under 128 means that many literal bytes plus one, over 128 a repeat, 128 the end. */
function decodeRunLength(raw: Uint8Array): Uint8Array {
  const out = createByteSink();
  let position = 0;
  while (position < raw.length) {
    const length = raw[position] as number;
    position += 1;
    if (length === 128) break;
    if (length < 128) {
      copyLiteralRun(raw, position, length + 1, out);
      position += length + 1;
      continue;
    }
    if (position >= raw.length) throw new PdfObjectsRefusal("stream-decode");
    const byte = raw[position] as number;
    position += 1;
    for (let index = 0; index < 257 - length; index += 1) out.push(byte);
  }
  return out.bytes();
}

/** `previous` with one byte more, copied without a JavaScript array in between (global review of 11/12/2026). */
function extendedBy(previous: Uint8Array, byte: number): Uint8Array {
  const entry = new Uint8Array(previous.length + 1);
  entry.set(previous);
  entry[previous.length] = byte;
  return entry;
}

/** §7.4.4.2: the entry one code stands for, the table grown by one when the code was already known. The code
 *  just past the table is the one the encoder emitted before we could learn it (`previous` plus its own first
 *  byte), the classic LZW special case; anything beyond that is not this stream. */
function readLzwEntry(table: Uint8Array[], code: number, previous: Uint8Array | undefined): Uint8Array {
  // §7.4.4.2: the table holds 4 096 codes at most — and once it is full it STOPS GROWING instead of growing for ever.
  // A stream that never emits code 256 would otherwise add one entry per decoded code, tens of millions of objects
  // before the output ceiling: a memory crash where the refusal is promised.
  const isTableFull = table.length >= 4096;
  if (code < table.length) {
    const known = table[code] as Uint8Array;
    if (previous !== undefined && !isTableFull) table.push(extendedBy(previous, known[0] as number));
    return known;
  }
  if (previous === undefined || code !== table.length) throw new PdfObjectsRefusal("stream-decode");
  const entry = extendedBy(previous, previous[0] as number);
  if (!isTableFull) table.push(entry);
  return entry;
}

/** §7.4.4.3 `EarlyChange`: the code length grows one code BEFORE the table is full, unless the parameter is 0.
 *  Beyond twelve bits the length does NOT move any more, and it does not refuse: a conforming stream that uses the
 *  last twelve-bit code, 4095, is legitimate, and a refusal there would refuse every LZW stream of about 8 KB and
 *  more. A code beyond the table is refused by `readLzwEntry`, which is where it really shows. */
function nextLzwCodeLength(tableSize: number, codeLength: number): number {
  if (tableSize >= 4096) return 12;
  if (tableSize >= 2048 && codeLength === 11) return 12;
  if (tableSize >= 1024 && codeLength === 10) return 11;
  if (tableSize >= 512 && codeLength === 9) return 10;
  return codeLength;
}

/** §7.4.4.3 Table 8: `EarlyChange` is 0 or 1, and NOTHING ELSE. It is added to the table size to decide the code
 *  length, so `-1000` would hold the length at nine bits for the whole stream and `1000` would jump it to twelve at
 *  once: in both cases the output text is silently WRONG, that is invented words. A refusal is better. */
function readEarlyChange(parms: PdfDictionary | undefined): number {
  const value = readIntegerEntry(parms ?? new Map(), "EarlyChange", 1, "predictor");
  if (value !== 0 && value !== 1) throw new PdfObjectsRefusal("stream-decode");
  return value;
}

/** The first 258 entries of an LZW table: the 256 bytes, then the two reserved codes. They NEVER change, so they are
 *  built once and for all — a stream that only emits code 256 would otherwise demand 258 allocations every nine bits,
 *  writing nothing to the output, so that the output ceiling could not bite. */
const LZW_INITIAL_TABLE: readonly Uint8Array[] = [
  ...Array.from({ length: 256 }, (_, byte) => Uint8Array.of(byte)),
  new Uint8Array(0),
  new Uint8Array(0),
];

/** §7.4.4.2: LZW with variable-length codes, 256 as clear-table and 257 as end-of-data. */
function decodeLzw(raw: Uint8Array, earlyChange: number): Uint8Array {
  const out = createByteSink();
  let table: Uint8Array[] = [];
  const resetTable = (): void => {
    // A `slice` of an array of 258 references, not 258 new typed arrays.
    table = LZW_INITIAL_TABLE.slice();
  };
  resetTable();

  let codeLength = 9;
  let previous: Uint8Array | undefined;
  let bitCount = 0;
  let bitBuffer = 0;

  for (let position = 0; position <= raw.length; position += 1) {
    if (position < raw.length) {
      bitBuffer = ((bitBuffer << 8) | (raw[position] as number)) >>> 0;
      bitCount += 8;
    } else if (bitCount < codeLength) break;

    while (bitCount >= codeLength) {
      const code = (bitBuffer >>> (bitCount - codeLength)) & ((1 << codeLength) - 1);
      bitCount -= codeLength;
      if (code === 257) return out.bytes();
      if (code === 256) {
        resetTable();
        codeLength = 9;
        previous = undefined;
        continue;
      }
      const entry = readLzwEntry(table, code, previous);
      out.pushAll(entry, 0, entry.length);
      previous = entry;
      codeLength = nextLzwCodeLength(table.length + earlyChange, codeLength);
    }
  }
  return out.bytes();
}

/** §7.2.2 Table 1. */
const isWhiteSpace = (byte: number): boolean =>
  byte === 0x20 || byte === 0x0a || byte === 0x0d || byte === 0x09 || byte === 0x0c || byte === 0x00;

/** The value of one hexadecimal digit, or -1 when the byte is not one. */
const hexDigitValue = (byte: number): number => {
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
  if (byte >= 0x41 && byte <= 0x46) return byte - 0x41 + 10;
  if (byte >= 0x61 && byte <= 0x66) return byte - 0x61 + 10;
  return -1;
};

/** §7.3.8.2 Table 5: `Filter` is a name or an array of names. A reference is not resolved here. */
function readFilterNames(dict: PdfDictionary): readonly string[] {
  const filter: PdfValue | undefined = dict.get("Filter");
  if (filter === undefined) return [];
  if (filter.kind === "name") return [filter.value];
  if (filter.kind === "array") {
    return filter.items.map((item) => {
      if (item.kind !== "name") throw new PdfObjectsRefusal("filter-unsupported");
      return item.value;
    });
  }
  throw new PdfObjectsRefusal("filter-unsupported");
}

/** An integer entry of a dictionary, or its default; a non-integer (a reference included) is refused. */
function readIntegerEntry(
  dict: PdfDictionary,
  key: string,
  fallback: number,
  reason: "predictor" | "object-stream",
): number {
  const value: PdfValue | undefined = dict.get(key);
  if (value === undefined) return fallback;
  if (value.kind !== "number" || !Number.isInteger(value.value)) throw new PdfObjectsRefusal(reason);
  return value.value;
}

/** §7.3.8.2 Table 5: the parameters of ONE filter of the chain. A dictionary is for a single filter; an array is
 *  parallel to `/Filter`, and a `null` in it means « no parameter ». A dictionary given with SEVERAL filters is
 *  what real writers emit for the one filter that can use a predictor, and that is where it is applied. */
function findDecodeParms(
  dict: PdfDictionary,
  index: number,
  filters: readonly string[],
  predictorFilterIndex: number,
): PdfDictionary | undefined {
  const parms: PdfValue | undefined = dict.get("DecodeParms") ?? dict.get("DP");
  if (parms === undefined || parms.kind === "null") return undefined;
  if (parms.kind === "dict") {
    if (filters.length === 1) return parms.entries;
    return index === predictorFilterIndex ? parms.entries : undefined;
  }
  if (parms.kind !== "array") throw new PdfObjectsRefusal("predictor");
  const item = parms.items[index];
  if (item === undefined || item.kind === "null") return undefined;
  if (item.kind !== "dict") throw new PdfObjectsRefusal("predictor");
  return item.entries;
}

/** §7.4.4.3 Table 8: the predictor a filter's parameters name, and the row shape it works on. */
interface PredictorShape {
  readonly predictor: number;
  readonly columns: number;
  readonly colors: number;
}

/** §7.4.4.4: the predictor and its shape, or `undefined` when there is none to undo. */
function readPredictor(parms: PdfDictionary | undefined): PredictorShape | undefined {
  if (parms === undefined) return undefined;
  const predictor = readIntegerEntry(parms, "Predictor", 1, "predictor");
  if (predictor === 1) return undefined;
  // 2 is the TIFF predictor: not implemented, and a silent pass-through would corrupt every row.
  if (predictor < 10 || predictor > 15) throw new PdfObjectsRefusal("predictor");
  if (readIntegerEntry(parms, "BitsPerComponent", 8, "predictor") !== 8) throw new PdfObjectsRefusal("predictor");
  const columns = readIntegerEntry(parms, "Columns", 1, "predictor");
  const colors = readIntegerEntry(parms, "Colors", 1, "predictor");
  if (columns < 1 || colors < 1) throw new PdfObjectsRefusal("predictor");
  return { predictor, columns, colors };
}

/** THE CHUNK MUST BE LARGER THAN DEFLATE'S WINDOW, and this is not a tuning knob.
 *  As soon as `inflateSync` is given an options object — and `maxOutputLength` forces us to pass one — the decoding
 *  runs by chunks of `chunkSize`. A back reference that points further back than the current chunk then fails as
 *  « invalid distance too far back ». DEFLATE's window is 32 KB (RFC 1951): a chunk smaller than the window cannot
 *  carry it. Measured on two real form streams decoding to 57 and 65 KB: 16 KB and 32 KB fail, 64 KB and above pass.
 *  Hence the first power of two above the window.
 *  `maxOutputLength` STAYS, for memory rather than for the refusal: our own buffer (`growBuffer`) refuses an oversized
 *  Flate on its own, but without the option zlib allocates the whole output BEFORE our buffer sees a byte. */
const INFLATE_CHUNK_BYTES = 64 * 1024;

/** §7.4.4: the Flate data inflated, every zlib failure turned into a refusal. */
function inflate(raw: Uint8Array): Uint8Array {
  try {
    return inflateSync(raw, { maxOutputLength: MAX_DECODED_STREAM_BYTES, chunkSize: INFLATE_CHUNK_BYTES });
  } catch (error) {
    // A zlib failure is a refusal, never a crash: the ceiling reached is a bound, truncated data or a wrong header
    // a damaged stream.
    if ((error as { code?: unknown }).code === "ERR_BUFFER_TOO_LARGE") throw new PdfObjectsRefusal("stream-too-large");
    throw new PdfObjectsRefusal("stream-decode");
  }
}

/** §7.4.4.4: the PNG row filters undone, by the one implementation (`unfilterPngRows`). */
function undoPredictor(data: Uint8Array, parms: PdfDictionary | undefined): Uint8Array {
  const shape = readPredictor(parms);
  if (shape === undefined) return data;
  const stride = shape.columns * shape.colors;
  const rows = data.length / (stride + 1);
  if (!Number.isInteger(rows)) throw new PdfObjectsRefusal("predictor");
  const unfiltered = unfilterPngRows(data, shape.columns, rows, shape.colors);
  if (unfiltered === undefined) throw new PdfObjectsRefusal("predictor");
  return unfiltered;
}

/** §7.4: the filters whose output is PIXELS, with their abbreviations of §8.9.7 Table 94 (`CCF`, `DCT`). None of them is ever
 *  applied here — the image decoders read those bytes themselves — but a chain may END with one, and then the filters
 *  BEFORE it are ours to undo (`decodeToImageFilter`). */
export const IMAGE_FILTERS: ReadonlySet<string> = new Set([
  "DCTDecode",
  "DCT",
  "JPXDecode",
  "JBIG2Decode",
  "CCITTFaxDecode",
  "CCF",
]);

/** One filter of §7.4, with its own parameters. The abbreviations of §8.9.7 Table 94 (`Fl`, `LZW`, `AHx`, `A85`,
 *  `RL`) belong to inline images; serving them here costs nothing. An IMAGE filter (`DCTDecode`, `JPXDecode`,
 *  `JBIG2Decode`, `CCITTFaxDecode`) is deliberately ABSENT from this table: those bytes are pixels, and the image
 *  path keeps them raw on purpose (`extractor/pdf-embedded-images.ts`). */
const STREAM_FILTERS: Readonly<Record<string, (data: Uint8Array, parms: PdfDictionary | undefined) => Uint8Array>> = {
  [FLATE_DECODE]: (data, parms) => undoPredictor(inflate(data), parms),
  Fl: (data, parms) => undoPredictor(inflate(data), parms),
  [LZW_DECODE]: (data, parms) => undoPredictor(decodeLzw(data, readEarlyChange(parms)), parms),
  LZW: (data, parms) => undoPredictor(decodeLzw(data, readEarlyChange(parms)), parms),
  ASCIIHexDecode: (data) => decodeAsciiHex(data),
  AHx: (data) => decodeAsciiHex(data),
  ASCII85Decode: (data) => decodeAscii85(data),
  A85: (data) => decodeAscii85(data),
  RunLengthDecode: (data) => decodeRunLength(data),
  RL: (data) => decodeRunLength(data),
};

/** A stream's filter chain, and which of its filters takes the predictor of a lone `/DecodeParms` dictionary. */
interface FilterChain {
  readonly filters: readonly string[];
  readonly predictorFilterIndex: number;
}

/** §7.4: the filter names of a stream dictionary, refused past `MAX_FILTER_CHAIN`.
 *  THE CHAIN IS BOUNDED: a `/Filter` of a hundred thousand names fits in half a megabyte, and each filter allocates
 *  its buffer. No honest file chains more than two filters (`[/A85 /Fl]`). */
function readFilterChain(dict: PdfDictionary): FilterChain {
  const filters = readFilterNames(dict);
  if (filters.length > MAX_FILTER_CHAIN) throw new PdfObjectsRefusal("filter-unsupported");
  // Searched once for the chain: it does not depend on the current filter, and a search per filter would be quadratic.
  return { filters, predictorFilterIndex: filters.findIndex(isPredictorFilter) };
}

/** The decoder of one stream filter, refused when we do not implement it.
 *  `Object.hasOwn`, never a bare lookup: the name comes from the FILE, and `/Filter /toString` would otherwise find a
 *  function on `Object.prototype` and return a string where bytes are promised. */
function findStreamFilter(filter: string): (data: Uint8Array, parms: PdfDictionary | undefined) => Uint8Array {
  const decode = Object.hasOwn(STREAM_FILTERS, filter) ? STREAM_FILTERS[filter] : undefined;
  if (decode === undefined) throw new PdfObjectsRefusal("filter-unsupported");
  return decode;
}

/** Refuses the output of a filter past the decoded ceiling. */
function checkDecodedLength(data: Uint8Array): void {
  if (data.length > MAX_DECODED_STREAM_BYTES) throw new PdfObjectsRefusal("stream-decode");
}

/** The decoded bytes of one stream, the whole chain applied in order (§7.4: the first filter named is the first
 *  applied). */
export const decodeStream: DecodeStream = (bytes, stream) => {
  const { filters, predictorFilterIndex } = readFilterChain(stream.dictionary);
  let data = bytes.subarray(stream.start, stream.start + stream.length);
  for (const [index, filter] of filters.entries()) {
    const decode = findStreamFilter(filter);
    data = decode(data, findDecodeParms(stream.dictionary, index, filters, predictorFilterIndex));
    checkDecodedLength(data);
  }
  return data;
};

/** §7.4, NAMES ONLY: why `decodeToImageFilter` would refuse this picture's chain, or `undefined` when it would not.
 *  Read without touching a byte, so a CAUSE can be named for a picture nobody decoded (`extractor/pdf-image-refusal.ts`).
 *  IT MUST AGREE WITH `decodeToImageFilter`, and a test holds the two against each other, dictionary by dictionary:
 *  same bound, same table, same « an image filter is the last or there is none ». What it cannot see is a refusal only
 *  the BYTES give — a truncated stream, the decoded ceiling — and those are not its job. */
export const findFilterChainRefusal = (dict: PdfDictionary): "filters" | undefined => {
  let filters: readonly string[];
  try {
    filters = readFilterNames(dict);
  } catch {
    // `/Filter` holds something that is not a name: `decodeToImageFilter` refuses it the same way.
    return "filters";
  }
  if (filters.length > MAX_FILTER_CHAIN) return "filters";
  for (const [index, filter] of filters.entries()) {
    if (IMAGE_FILTERS.has(filter)) {
      if (index !== filters.length - 1) return "filters";
      continue;
    }
    if (!Object.hasOwn(STREAM_FILTERS, filter)) return "filters";
  }
  return undefined;
};

/** A PICTURE's bytes with the non-image filters of its chain undone, and the image filter that is LEFT for the image
 *  decoders — `undefined` when the chain holds none, and the bytes are then the samples themselves.
 *  WHY IT EXISTS: a producer may compress a JPEG a second time, `/Filter [/FlateDecode /DCTDecode]`, and §7.4 says
 *  plainly that the filters before the image filter are the stream reader's to undo. `decodeStream` refuses such a
 *  chain, since an image filter is deliberately not one of its stream filters, and an image decoder that asks for a
 *  single filter does not recognise it either: without this, the picture would not be read at all.
 *  REFUSED: an image filter that is NOT the last of the chain (nothing is applied to pixels), and a second image
 *  filter. The chain's bound and the decoded ceiling are `decodeStream`'s own.
 *  `data` is given decrypted, because decryption comes before any filter (§7.6.2). */
export const decodeToImageFilter = (
  data: Uint8Array,
  dict: PdfDictionary,
): { readonly imageFilter: string | undefined; readonly data: Uint8Array } => {
  const { filters, predictorFilterIndex } = readFilterChain(dict);
  let decoded = data;
  for (const [index, filter] of filters.entries()) {
    if (IMAGE_FILTERS.has(filter)) {
      if (index !== filters.length - 1) throw new PdfObjectsRefusal("filter-unsupported");
      return { imageFilter: filter, data: decoded };
    }
    const decode = findStreamFilter(filter);
    decoded = decode(decoded, findDecodeParms(dict, index, filters, predictorFilterIndex));
    checkDecodedLength(decoded);
  }
  return { imageFilter: undefined, data: decoded };
};

/** The members of one object stream (§7.5.7), read on demand. */
export interface ObjectStreamMembers {
  /** The object numbers it holds, in the order its pairs give them. */
  readonly numbers: readonly number[];
  /** The member's value AND the number of nodes reading it makes us retain, or `undefined` when this stream does
   *  not hold that object. The node count comes through so that the compressed path — the cheapest to build for a
   *  hostile input — pays for what it retains, not only for its source bytes: a member of a few compressed kilobytes
   *  can retain a million nodes. */
  readMemberValue(num: number): { readonly value: PdfValue; readonly nodes: number } | undefined;
  /** How many bytes of the decompressed stream this member occupies, so that the caller can COUNT them: each read of
   *  a member is work, and a stream may name the same member thousands of times. 0 when this stream does not carry
   *  that object. */
  extentOf(num: number): number;
}

/** An unsigned integer at `from` in the decoded data, for the pairs of §7.5.7. */
function readIntegerAt(data: Uint8Array, from: number): { readonly value: number; readonly end: number } {
  let parsed;
  try {
    parsed = parseValue(data, from);
  } catch (error) {
    // Only OUR refusal is renamed: a defect of ours propagates, never disguised as a damaged file.
    if (!(error instanceof PdfObjectsRefusal)) throw error;
    throw new PdfObjectsRefusal("object-stream");
  }
  if (parsed.value.kind !== "number" || !Number.isInteger(parsed.value.value) || parsed.value.value < 0) {
    throw new PdfObjectsRefusal("object-stream");
  }
  return { value: parsed.value.value, end: parsed.end };
}

/** §7.5.7: the `count` pairs of `objectNumber offset` that open the decoded data, each offset turned into the
 *  member's start from `first`. The first pair to name an object wins. */
function readMemberPairs(
  data: Uint8Array,
  count: number,
  first: number,
): { readonly numbers: readonly number[]; readonly offsets: ReadonlyMap<number, number> } {
  const numbers: number[] = [];
  const offsets = new Map<number, number>();
  let position = 0;
  for (let index = 0; index < count; index += 1) {
    if (position >= first) throw new PdfObjectsRefusal("object-stream");
    const objectNumber = readIntegerAt(data, position);
    const offset = readIntegerAt(data, objectNumber.end);
    const start = first + offset.value;
    if (start >= data.length) throw new PdfObjectsRefusal("object-stream");
    if (!offsets.has(objectNumber.value)) {
      offsets.set(objectNumber.value, start);
      numbers.push(objectNumber.value);
    }
    position = offset.end;
  }
  return { numbers, offsets };
}

/** Where the member starting at `start` ends: the next member's start, or the end of the decompressed data. A binary
 *  search over the sorted starts. */
function findNextStart(sortedStarts: readonly number[], start: number, dataLength: number): number {
  let low = 0;
  let high = sortedStarts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((sortedStarts[middle] as number) > start) high = middle;
    else low = middle + 1;
  }
  return sortedStarts[low] ?? dataLength;
}

/** §7.5.7: `N` pairs of `objectNumber offset`, then the members themselves from `First`. */
export function readObjectStream(bytes: Uint8Array, stream: PdfStream, decode: DecodeStream): ObjectStreamMembers {
  const count = readIntegerEntry(stream.dictionary, "N", -1, "object-stream");
  const first = readIntegerEntry(stream.dictionary, "First", -1, "object-stream");
  if (count < 0 || first < 0 || count > MAX_OBJECT_STREAM_MEMBERS) throw new PdfObjectsRefusal("object-stream");

  const data = decode(bytes, stream);
  // Each pair needs at least two bytes: a count beyond that cannot be honest, whatever the dictionary claims.
  if (count > data.length / 2 || first > data.length) throw new PdfObjectsRefusal("object-stream");

  const { numbers, offsets } = readMemberPairs(data, count, first);
  // SORTED ONCE: sorting the offsets at each `extentOf` would cost N log N per object read.
  const sortedStarts = [...offsets.values()].sort((left, right) => left - right);

  return {
    numbers,
    extentOf: (num) => {
      const start = offsets.get(num);
      if (start === undefined) return 0;
      return findNextStart(sortedStarts, start, data.length) - start;
    },
    readMemberValue: (num) => {
      const start = offsets.get(num);
      if (start === undefined) return undefined;
      try {
        const parsed = parseValue(data, start);
        return { value: parsed.value, nodes: parsed.nodes };
      } catch (error) {
        // Same rule as `readIntegerAt`: our refusal is renamed, anything else propagates.
        if (!(error instanceof PdfObjectsRefusal)) throw error;
        throw new PdfObjectsRefusal("object-stream", num);
      }
    },
  };
}
