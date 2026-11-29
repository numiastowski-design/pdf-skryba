/** The cross-reference section of a PDF and its trailer, chain of incremental updates included — a classic TABLE
 *  or a cross-reference STREAM (ISO 32000-1 §7.5.4 table, §7.5.5 `startxref` and file trailer, §7.5.6 incremental
 *  updates, §7.5.8 cross-reference streams, §7.5.8.4 hybrid files).
 *  Decides: which `startxref` is read (the LAST one of the file's tail), where one object's bytes are said to be,
 *  that the NEWEST section wins for an object and for a trailer key, that a free entry hides an older placement,
 *  and every refusal — a chain that loops or runs too long, an offset that is not an integer inside the file, a
 *  table whose shape is not the one §7.5.4 fixes. Never a reconstruction: a table that does not read is refused.
 *  NOT here: whether the object FOUND at an offset carries the expected number (the document layer checks that,
 *  which is how a stale table shows), the MEMBERS of an object stream (`streams.ts`), the lexer and the objects
 *  themselves (`parse.ts`).
 *
 *  ITS OWN SCANNER, on purpose. A cross-reference table is not general PDF syntax: §7.5.4 allows digits, single
 *  spaces, end-of-line markers and two keywords, and no comment. A small scanner reads exactly that grammar;
 *  borrowing the lexer of `parse.ts` would read MORE than the clause allows. The trailer dictionary, which IS general
 *  syntax, is read by `parseValue`. */

import {
  MAX_DOCUMENT_BYTES,
  MAX_XREF_ENTRIES,
  MAX_XREF_FIELD_BYTES,
  MAX_XREF_SECTIONS,
  STARTXREF_SEARCH_BYTES,
} from "./bounds";
import type { PdfDictionary, PdfStream, PdfValue } from "./objects";
import { parseIndirectObject, parseValue } from "./parse";
import { PdfObjectsRefusal } from "./refusal";
import { decodeStream } from "./streams";

/** Where one object is: at a byte offset of the file, or inside an object stream (§7.5.7). */
export type XrefEntry =
  | { readonly kind: "offset"; readonly offset: number; readonly generationNumber: number }
  | { readonly kind: "compressed"; readonly container: number; readonly index: number };

export interface Xref {
  /** In-use objects only, by object number. A free object is absent. */
  readonly entries: ReadonlyMap<number, XrefEntry>;
  /** The sections' trailers merged, the newest winning key by key (§7.5.6). */
  readonly trailer: PdfDictionary;
}

/** §7.5.4: the smallest an entry can be written, `0000000000 00000 n` plus one end-of-line byte. */
const MIN_ENTRY_BYTES = 19;
/** Longest token this grammar can hold: a ten-digit offset. Anything longer is not this grammar.
 *  Exported so that its test makes it bite with its real value rather than a copy. */
export const MAX_TABLE_TOKEN_BYTES = 32;

const STARTXREF = "startxref";
const DIGITS = /^\d+$/;

// §7.2.2 Table 1: the white-space characters, by the standard's own abbreviations.
const NUL = 0x00;
const HT = 0x09;
const LF = 0x0a;
const FF = 0x0c;
const CR = 0x0d;
const SP = 0x20;

const isTableSpace = (byte: number): boolean =>
  byte === SP || byte === LF || byte === CR || byte === HT || byte === FF || byte === NUL;

/** The first position at or after `from` that is not white space. */
const skipTableSpace = (bytes: Uint8Array, from: number): number => {
  let position = from;
  while (position < bytes.length && isTableSpace(bytes[position] as number)) position += 1;
  return position;
};

interface TableToken {
  readonly text: string;
  /** Offset just past the token. */
  readonly end: number;
}

/** The next run of non-space bytes, as latin1 text; `undefined` at the end of the bytes or past the token ceiling. */
function readTableToken(bytes: Uint8Array, from: number): TableToken | undefined {
  const start = skipTableSpace(bytes, from);
  let position = start;
  while (position < bytes.length && !isTableSpace(bytes[position] as number)) {
    position += 1;
    if (position - start > MAX_TABLE_TOKEN_BYTES) return undefined;
  }
  if (position === start) return undefined;
  return { text: Buffer.from(bytes.subarray(start, position)).toString("latin1"), end: position };
}

/** The token at `from`, refused when absent. */
function expectToken(bytes: Uint8Array, from: number, reason: "xref-syntax" | "xref-offset"): TableToken {
  const token = readTableToken(bytes, from);
  if (token === undefined) throw new PdfObjectsRefusal(reason);
  return token;
}

/** A non-negative integer token, refused when it is anything else. */
function expectInteger(bytes: Uint8Array, from: number, reason: "xref-syntax" | "xref-offset"): TableToken {
  const token = expectToken(bytes, from, reason);
  if (!DIGITS.test(token.text)) throw new PdfObjectsRefusal(reason);
  return token;
}

/** §7.5.5: the offset the LAST `startxref` of the file's tail gives. */
function findLastStartxref(bytes: Uint8Array): number {
  const from = Math.max(0, bytes.length - STARTXREF_SEARCH_BYTES);
  const tail = Buffer.from(bytes.subarray(from)).toString("latin1");
  const keywordAt = tail.lastIndexOf(STARTXREF);
  if (keywordAt < 0) throw new PdfObjectsRefusal("startxref-missing");
  const offset = Number(expectInteger(bytes, from + keywordAt + STARTXREF.length, "xref-offset").text);
  if (offset >= bytes.length) throw new PdfObjectsRefusal("xref-offset");
  return offset;
}

/** A free entry is kept while sections are merged, so that it can HIDE an older placement, then dropped. */
type MergedEntry = XrefEntry | { readonly kind: "free" };

interface XrefSection {
  readonly entries: ReadonlyMap<number, MergedEntry>;
  readonly trailer: PdfDictionary;
}

/** What reading the cross-reference chain MAKES the document's cumulative budget PAY: the bytes it decompresses.
 *  WHY IT IS A PARAMETER: `readXref` runs BEFORE the document exists, hence before its budget, and each of up to
 *  `MAX_XREF_SECTIONS` cross-reference streams may inflate `MAX_DECODED_STREAM_BYTES`. The document passes ITS OWN
 *  budget, so that the two counts make only one. */
export type SpendBytes = (bytes: number) => void;

/** §7.5.4: `xref`, then subsections of `start count` and their entries, then `trailer` and its dictionary. */
function readSection(bytes: Uint8Array, offset: number, spend: SpendBytes): XrefSection {
  const keyword = readTableToken(bytes, offset);
  // A file may put a cross-reference STREAM where the table would be (§7.5.8).
  if (keyword?.text !== "xref") return readStreamSection(bytes, offset, spend);

  const entries = new Map<number, MergedEntry>();
  let position = keyword.end;
  for (;;) {
    const head = expectToken(bytes, position, "xref-syntax");
    if (head.text === "trailer") {
      const { value } = parseValue(bytes, head.end);
      if (value.kind !== "dict") throw new PdfObjectsRefusal("xref-syntax");
      return { entries, trailer: value.entries };
    }
    if (!DIGITS.test(head.text)) throw new PdfObjectsRefusal("xref-syntax");
    const count = expectInteger(bytes, head.end, "xref-syntax");
    position = readSubsection(bytes, Number(head.text), Number(count.text), count.end, entries);
  }
}

/** One subsection's `count` entries, read from `from`. Returns where to go on. */
function readSubsection(
  bytes: Uint8Array,
  firstObjectNumber: number,
  count: number,
  from: number,
  entries: Map<number, MergedEntry>,
): number {
  // Bounded BEFORE the loop: a count bigger than the bytes left cannot be honest, whatever it claims.
  if (count > (bytes.length - from) / MIN_ENTRY_BYTES) throw new PdfObjectsRefusal("xref-syntax");
  if (entries.size + count > MAX_XREF_ENTRIES) throw new PdfObjectsRefusal("xref-too-large");

  let position = from;
  for (let index = 0; index < count; index += 1) {
    const read = readEntry(bytes, position);
    const objectNumber = firstObjectNumber + index;
    // The first section to place an object wins: the chain is walked newest first (§7.5.6).
    if (!entries.has(objectNumber)) entries.set(objectNumber, read.entry);
    position = read.end;
  }
  return position;
}

/** §7.5.4: one entry, `nnnnnnnnnn ggggg n` or `… f`, read by token rather than by its twenty bytes. */
function readEntry(bytes: Uint8Array, from: number): { readonly entry: MergedEntry; readonly end: number } {
  const offset = expectInteger(bytes, from, "xref-syntax");
  const generation = expectInteger(bytes, offset.end, "xref-syntax");
  const type = expectToken(bytes, generation.end, "xref-syntax");
  if (type.text !== "n" && type.text !== "f") throw new PdfObjectsRefusal("xref-syntax");
  const entry: MergedEntry =
    type.text === "f"
      ? { kind: "free" }
      : { kind: "offset", offset: Number(offset.text), generationNumber: Number(generation.text) };
  return { entry, end: type.end };
}

/** A big-endian unsigned integer on `width` bytes; a width of 0 means "take the default" (§7.5.8.2). */
function readBigEndian(data: Uint8Array, from: number, width: number, fallback: number): number {
  if (width === 0) return fallback;
  let value = 0;
  for (let index = 0; index < width; index += 1) value = value * 256 + (data[from + index] as number);
  return value;
}

/** §7.5.8.2: `/W`, exactly three field widths, each small enough to mean something. */
function readFieldWidths(dict: PdfDictionary): readonly [number, number, number] {
  const widthArray: PdfValue | undefined = dict.get("W");
  if (widthArray?.kind !== "array" || widthArray.items.length !== 3) throw new PdfObjectsRefusal("xref-stream");
  const widths = widthArray.items.map(readFieldWidth);
  return [widths[0] as number, widths[1] as number, widths[2] as number];
}

/** One width of `/W`: an integer from 0 to `MAX_XREF_FIELD_BYTES`; anything else refuses the section. */
function readFieldWidth(item: PdfValue): number {
  if (item.kind !== "number" || !Number.isInteger(item.value) || item.value < 0 || item.value > MAX_XREF_FIELD_BYTES)
    throw new PdfObjectsRefusal("xref-stream");
  return item.value;
}

/** A non-negative integer of a cross-reference stream's dictionary; anything else refuses the section. */
function readWholeNumber(value: PdfValue | undefined): number {
  if (value?.kind !== "number" || !Number.isInteger(value.value) || value.value < 0)
    throw new PdfObjectsRefusal("xref-stream");
  return value.value;
}

/** §7.5.8.2: `/Index`, pairs of first object number and count; its default is `[0 Size]`. */
function readIndexRanges(dict: PdfDictionary): readonly (readonly [number, number])[] {
  const index: PdfValue | undefined = dict.get("Index");
  if (index === undefined) return [[0, readWholeNumber(dict.get("Size"))]];
  if (index.kind !== "array" || index.items.length === 0 || index.items.length % 2 !== 0)
    throw new PdfObjectsRefusal("xref-stream");

  const ranges: (readonly [number, number])[] = [];
  for (let item = 0; item < index.items.length; item += 2) {
    ranges.push([readWholeNumber(index.items[item]), readWholeNumber(index.items[item + 1])]);
  }
  return ranges;
}

/** §7.5.8: the stream object at `offset`, which must be a cross-reference stream (`/Type /XRef`). */
function parseXrefStream(bytes: Uint8Array, offset: number): PdfStream {
  let object;
  try {
    // An indirect `/Length` cannot be resolved here: resolving it would need the very section being read.
    object = parseIndirectObject(bytes, offset, () => undefined);
  } catch (error) {
    // Whatever our parser refuses at that offset, it is not a cross-reference section. Only OUR refusal is renamed:
    // a defect of ours propagates, never disguised as a damaged file.
    if (!(error instanceof PdfObjectsRefusal)) throw error;
    throw new PdfObjectsRefusal("xref-offset");
  }
  const stream = object.value;
  if (stream.kind !== "stream") throw new PdfObjectsRefusal("xref-offset");
  const type: PdfValue | undefined = stream.dictionary.get("Type");
  if (type?.kind !== "name" || type.value !== "XRef") throw new PdfObjectsRefusal("xref-stream");
  return stream;
}

/** §7.5.8: the cross-reference STREAM at `offset`. Its own dictionary IS the trailer (§7.5.8.2). */
function readStreamSection(bytes: Uint8Array, offset: number, spend: SpendBytes): XrefSection {
  const stream = parseXrefStream(bytes, offset);
  const shape = readStreamShape(stream.dictionary);
  const data = decodeStream(bytes, stream);
  // Paid BEFORE being read: it is the decompression that costs, and a section that inflates must be counted even if
  // its shape makes it refused on the next line.
  spend(data.length);
  if (shape.total * shape.rowBytes > data.length) throw new PdfObjectsRefusal("xref-stream");
  return { entries: readStreamRows(data, shape), trailer: stream.dictionary };
}

/** §7.5.8.3: the rows of a decoded cross-reference stream, one per object of its `/Index` ranges; the first row to
 *  place an object wins. */
function readStreamRows(data: Uint8Array, shape: XrefStreamShape): Map<number, MergedEntry> {
  const entries = new Map<number, MergedEntry>();
  let position = 0;
  for (const [firstObjectNumber, count] of shape.ranges) {
    for (let index = 0; index < count; index += 1) {
      const objectNumber = firstObjectNumber + index;
      if (!entries.has(objectNumber)) entries.set(objectNumber, readStreamEntry(data, position, shape.widths));
      position += shape.rowBytes;
    }
  }
  return entries;
}

/** What the dictionary of a cross-reference stream says of its rows. */
interface XrefStreamShape {
  readonly widths: readonly [number, number, number];
  readonly rowBytes: number;
  readonly ranges: readonly (readonly [number, number])[];
  readonly total: number;
}

/** §7.5.8.2: what the dictionary of a cross-reference stream says of its rows, all checked before a byte is read. */
function readStreamShape(dict: PdfDictionary): XrefStreamShape {
  const widths = readFieldWidths(dict);
  const rowBytes = widths[0] + widths[1] + widths[2];
  if (rowBytes === 0) throw new PdfObjectsRefusal("xref-stream");
  const ranges = readIndexRanges(dict);
  const total = ranges.reduce((sum, [, count]) => sum + count, 0);
  if (total > MAX_XREF_ENTRIES) throw new PdfObjectsRefusal("xref-too-large");
  return { widths, rowBytes, ranges, total };
}

/** §7.5.8.3: one row of a cross-reference stream — its type, then two fields whose meaning the type gives. */
function readStreamEntry(
  data: Uint8Array,
  position: number,
  [typeWidth, secondWidth, thirdWidth]: readonly [number, number, number],
): MergedEntry {
  // A width of 0 for the type field means type 1, the only default the clause gives.
  const type = readBigEndian(data, position, typeWidth, 1);
  const second = readBigEndian(data, position + typeWidth, secondWidth, 0);
  const third = readBigEndian(data, position + typeWidth + secondWidth, thirdWidth, 0);
  if (type === 1) return { kind: "offset", offset: second, generationNumber: third };
  if (type === 2) return { kind: "compressed", container: second, index: third };
  // Type 0 is a free object; any OTHER type stands for the null object, which is the same thing for us: the
  // object is not there, and it hides an older placement.
  return { kind: "free" };
}

/** A byte offset a trailer entry gives, checked to be an integer inside the file; `undefined` when the entry is absent. */
function readTrailerOffset(trailer: PdfDictionary, key: "XRefStm" | "Prev", bytes: Uint8Array): number | undefined {
  const offset: PdfValue | undefined = trailer.get(key);
  if (offset === undefined) return undefined;
  if (offset.kind !== "number" || !Number.isInteger(offset.value) || offset.value < 0 || offset.value >= bytes.length) {
    throw new PdfObjectsRefusal("xref-offset");
  }
  return offset.value;
}

/** §7.5.8.4: a hybrid file's classic table points at a stream that holds the compressed objects it cannot name. */
function readHybridOffset(trailer: PdfDictionary, bytes: Uint8Array): number | undefined {
  return readTrailerOffset(trailer, "XRefStm", bytes);
}

/** §7.5.6: the previous section's offset. */
function readPrevOffset(trailer: PdfDictionary, bytes: Uint8Array): number | undefined {
  return readTrailerOffset(trailer, "Prev", bytes);
}

/** The newest placement of an object wins, and the ceiling of `bounds.ts` is held for the WHOLE chain — which is
 *  what it says it is, and what sixty-four sections would otherwise defeat one section at a time. */
function mergeSection(merged: Map<number, MergedEntry>, entries: ReadonlyMap<number, MergedEntry>): void {
  for (const [objectNumber, entry] of entries) {
    if (merged.has(objectNumber)) continue;
    if (merged.size >= MAX_XREF_ENTRIES) throw new PdfObjectsRefusal("xref-too-large");
    merged.set(objectNumber, entry);
  }
}

/** §7.5.8.4: in a hybrid file, the classic table marks the compressed objects FREE — so that a reader of the older
 *  format sees them as absent — and the `/XRefStm` says where they really are. A reader that understands streams must
 *  therefore let the stream OVERRIDE the free entries of its own section, which is the whole point of the entry: merged
 *  after the table under the "first wins" rule, the stream would never bring anything, since the objects it describes
 *  are precisely those the table says are free. */
function foldHybridStream(
  bytes: Uint8Array,
  trailer: PdfDictionary,
  section: ReadonlyMap<number, MergedEntry>,
  visited: Set<number>,
  spend: SpendBytes,
): ReadonlyMap<number, MergedEntry> {
  const hybridOffset = readHybridOffset(trailer, bytes);
  if (hybridOffset === undefined || visited.has(hybridOffset)) return section;
  visited.add(hybridOffset);

  const entries = new Map(section);
  for (const [objectNumber, entry] of readStreamSection(bytes, hybridOffset, spend).entries) {
    const placed = entries.get(objectNumber);
    // The table's own placements win; what it marks free is what the stream is there to supply.
    if (placed === undefined || placed.kind === "free") entries.set(objectNumber, entry);
  }
  return entries;
}

/** A budget of our own, when the caller gives none: no reading of the chain goes unbudgeted. The document passes its
 *  own, which also counts everything else. */
const createOwnBudget = (): SpendBytes => {
  let spent = 0;
  return (bytes: number): void => {
    spent += bytes;
    if (spent > MAX_DOCUMENT_BYTES) throw new PdfObjectsRefusal("document-too-large");
  };
};

/** The whole chain, newest section first. */
export function readXref(bytes: Uint8Array, spend: SpendBytes = createOwnBudget()): Xref {
  const merged = new Map<number, MergedEntry>();
  const trailer = new Map<string, PdfValue>();
  const visited = new Set<number>();

  let offset: number | undefined = findLastStartxref(bytes);
  while (offset !== undefined) {
    if (visited.size >= MAX_XREF_SECTIONS) throw new PdfObjectsRefusal("xref-chain");
    if (visited.has(offset)) throw new PdfObjectsRefusal("xref-chain");
    visited.add(offset);

    const section = readSection(bytes, offset, spend);
    // The hybrid stream of THIS section is folded in before the section is merged (§7.5.8.4), its dictionary
    // bringing no trailer key.
    mergeSection(merged, foldHybridStream(bytes, section.trailer, section.entries, visited, spend));
    for (const [key, value] of section.trailer) if (!trailer.has(key)) trailer.set(key, value);
    offset = readPrevOffset(section.trailer, bytes);
  }

  const entries = new Map<number, XrefEntry>();
  for (const [objectNumber, entry] of merged) if (entry.kind !== "free") entries.set(objectNumber, entry);
  return { entries, trailer };
}
