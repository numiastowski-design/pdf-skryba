/** The CCITT fax image (ITU-T T.4 and T.6, ISO 32000-1 §7.4.6 `CCITTFaxDecode`), decoded to packed bits.
 *  Decides: the bits of each row, in PDF's convention (`BlackIs1` false: a 0 bit is black), and the reading of the
 *  three encodings: K < 0 (Group 4, every row 2D), K = 0 (Group 3, every row 1D), K > 0 (Group 3 mixed, the next bit
 *  tells the row's kind). A short stream leaves the missing rows white.
 *  Written limits: the Group 3 byte-alignment flag is kept as PDFium keeps it (once a row's alignment bit is found
 *  set, alignment stops for the rest of the stream); a stream past its end is read as zeros.
 *  NOT here: the image dictionary (`/Width`, `/Decode`…: the caller passes the numbers), the image's pixels as a
 *  picture (`extractor/pdf-images.ts`). */
// Copyright 2014 The PDFium Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file (see THIRD-PARTY.md, « PDFium »).
//
// Ported to TypeScript from PDFium's core/fxcodec/fax/faxmodule.cpp (the decoding half: FindBit,
// FaxG4FindB1B2, FaxFillBits, FaxGetRun, FaxG4GetRow, FaxSkipEOL, FaxGet1DLine and FaxDecoder). The
// algorithm and its order of operations are kept line for line; only the memory handling changed.

import { FAX_BLACK_RUN_INS, FAX_WHITE_RUN_INS } from "./ccitt-run-tables";

/** PDFium's limit on either side of the image (`kFaxMaxImageDimension`). */
const MAX_DIMENSION = 65535;

/** Bytes of decoded rows we accept for one image: a limit of ours, since 65535 × 65535 pixels is half a gigabyte. */
const MAX_CCITT_BYTES = 64 * 1024 * 1024;

/** Bytes of a row: PDFium's pitch is 32-bit aligned. */
const computePitch = (columns: number): number => Math.ceil(columns / 32) * 4;

/** The position of the most significant set bit of a byte, counted from the top: `kOneLeadPos` of PDFium. */
const findLeadingBitPosition = (byte: number): number => Math.clz32(byte) - 24;

/** Parameters of the decoding, as the PDF dictionary gives them (§7.4.6, Table 11). */
export interface CcittOptions {
  /** `K`: < 0 Group 4, 0 Group 3 one-dimensional, > 0 Group 3 mixed. */
  readonly K: number;
  readonly EndOfLine: boolean;
  readonly EncodedByteAlign: boolean;
  readonly BlackIs1: boolean;
  /** `Columns` (default 1728 in the PDF; the caller resolves it). */
  readonly Columns: number;
  /** `Rows`: the height. A zero is the image's own height, the caller resolves it. */
  readonly Rows: number;
}

/** The decoded image: `rows` rows of `pitch` bytes each, `columns` pixels per row. */
export interface CcittImage {
  readonly columns: number;
  readonly rows: number;
  readonly pitch: number;
  readonly bits: Uint8Array;
}

/** A reader of the stream bit by bit, with PDFium's `NextBit`: the position advances, and past the end a bit is 0. */
class BitReader {
  position = 0;
  constructor(
    readonly bytes: Uint8Array,
    readonly sizeInBits: number,
  ) {}

  readBit(): boolean {
    const bitPosition = this.position;
    this.position += 1;
    const byte = this.bytes[bitPosition >> 3] ?? 0;
    return (byte & (1 << (7 - (bitPosition % 8)))) !== 0;
  }
}

/** The first position from `start` (below `max`) where a bit equals `bit`, or `max` when there is none. PDFium's `FindBit`. */
function findBit(data: Uint8Array, max: number, start: number, bit: boolean): number {
  if (start >= max) return max;
  const inversionMask = bit ? 0x00 : 0xff;
  let position = start;
  while (position < max) {
    const byte = ((data[position >> 3] ?? 0) ^ inversionMask) & (0xff >> (position % 8));
    if (byte !== 0) return Math.min((position & ~7) + findLeadingBitPosition(byte), max);
    position = (position & ~7) + 8;
  }
  return max;
}

/** The changing elements b1 and b2 of the reference line, after the position a0 (ITU-T T.4 §4.2.1.3.2). */
function findB1B2(referenceLine: Uint8Array, columns: number, a0: number, isA0White: boolean): [number, number] {
  let isFirstBitSet = a0 < 0 || ((referenceLine[a0 >> 3] ?? 0) & (1 << (7 - (a0 % 8)))) !== 0;
  let b1 = findBit(referenceLine, columns, a0 + 1, !isFirstBitSet);
  if (b1 >= columns) return [columns, columns];
  if (isFirstBitSet === !isA0White) {
    b1 = findBit(referenceLine, columns, b1 + 1, isFirstBitSet);
    isFirstBitSet = !isFirstBitSet;
  }
  if (b1 >= columns) return [columns, columns];
  const b2 = findBit(referenceLine, columns, b1 + 1, isFirstBitSet);
  return [b1, b2];
}

/** Clears the bits of `[startPosition, endPosition)` in the row (a black run). PDFium subtracts each bit: the same bit
 *  cleared twice wraps, and it is kept so. */
function fillBits(codingLine: Uint8Array, columns: number, startPosition: number, endPosition: number): void {
  const start = Math.max(startPosition, 0);
  const end = Math.min(Math.max(endPosition, 0), columns);
  if (start >= end) return;
  const firstByte = start >> 3;
  const lastByte = (end - 1) >> 3;
  const subtractBit = (index: number, bit: number): void => {
    codingLine[index] = ((codingLine[index] ?? 0) - bit) & 0xff;
  };
  if (firstByte === lastByte) {
    for (let bitIndex = start % 8; bitIndex <= (end - 1) % 8; bitIndex += 1)
      subtractBit(firstByte, 1 << (7 - bitIndex));
    return;
  }
  for (let bitIndex = start % 8; bitIndex < 8; bitIndex += 1) subtractBit(firstByte, 1 << (7 - bitIndex));
  for (let bitIndex = 0; bitIndex <= (end - 1) % 8; bitIndex += 1) subtractBit(lastByte, 1 << (7 - bitIndex));
  if (lastByte > firstByte + 1) codingLine.fill(0, firstByte + 1, lastByte);
}

/** One run length, read with a run-length code table (`FAX_WHITE_RUN_INS` or `FAX_BLACK_RUN_INS`). -1 when no code
 *  matches. PDFium's `FaxGetRun`. */
function readRunCode(table: readonly number[], reader: BitReader): number {
  let code = 0;
  let index = 0;
  for (;;) {
    const count = table[index];
    index += 1;
    if (count === 0xff || count === undefined) return -1;
    if (reader.position >= reader.sizeInBits) return -1;
    code <<= 1;
    if (reader.readBit()) code += 1;
    const end = index + count * 3;
    for (; index < end; index += 3) {
      if (table[index] === code) return (table[index + 1] ?? 0) + (table[index + 2] ?? 0) * 256;
    }
  }
}

/** One two-dimensional coding mode, as read from the bits: a vertical mode with its offset, or a fixed mode. */
type G4Mode =
  | { readonly kind: "vertical"; readonly delta: number }
  | { readonly kind: "horizontal" }
  | { readonly kind: "pass" }
  | { readonly kind: "skip" }
  | { readonly kind: "end" };

const G4_END: G4Mode = { kind: "end" };
const G4_HORIZONTAL: G4Mode = { kind: "horizontal" };
const G4_PASS: G4Mode = { kind: "pass" };
const G4_SKIP: G4Mode = { kind: "skip" };

const isAtEnd = (reader: BitReader): boolean => reader.position >= reader.sizeInBits;

/** The mode codes that start with `000`: pass, the larger vertical offsets, and the extension. */
function readLongMode(reader: BitReader): G4Mode {
  if (isAtEnd(reader)) return G4_END;
  if (reader.readBit()) return G4_PASS;
  if (isAtEnd(reader)) return G4_END;
  const isFifthBitSet = reader.readBit();
  if (isAtEnd(reader)) return G4_END;
  const isSixthBitSet = reader.readBit();
  if (isFifthBitSet) return { kind: "vertical", delta: isSixthBitSet ? 2 : -2 }; // Vertical VR(2), VL(2).
  if (isSixthBitSet) {
    if (isAtEnd(reader)) return G4_END;
    return { kind: "vertical", delta: reader.readBit() ? 3 : -3 }; // Vertical VR(3), VL(3).
  }
  if (isAtEnd(reader)) return G4_END;
  // Extension: a set bit skips three, otherwise the row ends.
  if (reader.readBit()) {
    reader.position += 3;
    return G4_SKIP;
  }
  reader.position += 5;
  return G4_END;
}

/** The next two-dimensional mode code (T.6 Table 1). */
function readG4Mode(reader: BitReader): G4Mode {
  if (reader.readBit()) return { kind: "vertical", delta: 0 };
  if (isAtEnd(reader)) return G4_END;
  const isSecondBitSet = reader.readBit();
  if (isAtEnd(reader)) return G4_END;
  const isThirdBitSet = reader.readBit();
  if (isSecondBitSet) return { kind: "vertical", delta: isThirdBitSet ? 1 : -1 }; // Vertical VR(1), VL(1).
  if (isThirdBitSet) return G4_HORIZONTAL;
  return readLongMode(reader);
}

/** A whole run: the make-up codes (64 or more) then the terminating code, summed. A failed code counts -1, as PDFium does. */
function readWholeRun(table: readonly number[], reader: BitReader): number {
  let total = 0;
  for (;;) {
    const run = readRunCode(table, reader);
    total += run;
    if (run < 64) return total;
  }
}

/** Horizontal mode: two runs, a0 to a1 then a1 to a2. Returns a2, or `undefined` when a run is unreadable. */
function readHorizontal(
  reader: BitReader,
  codingLine: Uint8Array,
  columns: number,
  a0: number,
  isA0White: boolean,
): number | undefined {
  let firstRunLength = readWholeRun(isA0White ? FAX_WHITE_RUN_INS : FAX_BLACK_RUN_INS, reader);
  if (a0 < 0) firstRunLength += 1;
  if (firstRunLength < 0) return undefined;
  const a1 = a0 + firstRunLength;
  if (!isA0White) fillBits(codingLine, columns, a0, a1);
  const secondRunLength = readWholeRun(isA0White ? FAX_BLACK_RUN_INS : FAX_WHITE_RUN_INS, reader);
  if (secondRunLength < 0) return undefined;
  const a2 = a1 + secondRunLength;
  if (isA0White) fillBits(codingLine, columns, a1, a2);
  return a2;
}

/** The position state of a two-dimensional row: the changing element `a0` and its colour. */
interface G4State {
  a0: number;
  isA0White: boolean;
}

/** What a two-dimensional row works on: the bits in, the coding line out, the reference line above it. */
interface G4Row {
  readonly reader: BitReader;
  readonly codingLine: Uint8Array;
  readonly referenceLine: Uint8Array;
  readonly columns: number;
}

/** Applies one mode to the row. Returns false when the row is over. */
function applyG4Mode(mode: G4Mode, row: G4Row, state: G4State): boolean {
  const { reader, codingLine, referenceLine, columns } = row;
  const { a0, isA0White } = state;
  const [b1, b2] = findB1B2(referenceLine, columns, a0, isA0White);
  switch (mode.kind) {
    case "end":
      return false;
    case "skip":
      return true;
    case "horizontal": {
      const a2 = readHorizontal(reader, codingLine, columns, a0, isA0White);
      if (a2 === undefined || a2 >= columns) return false;
      state.a0 = a2;
      return true;
    }
    case "pass":
      if (!isA0White) fillBits(codingLine, columns, a0, b2);
      if (b2 >= columns) return false;
      state.a0 = b2;
      return true;
    case "vertical": {
      const a1 = b1 + mode.delta;
      if (!isA0White) fillBits(codingLine, columns, a0, a1);
      // The position of a picture element must increase.
      if (a1 >= columns || a0 >= a1) return false;
      state.a0 = a1;
      state.isA0White = !isA0White;
      return true;
    }
  }
}

/** One row in two dimensions (Group 4, or a mixed Group 3 row), T.4 §4.2.1.3 and T.6. PDFium's `FaxG4GetRow`. */
function decodeTwoDimensionalRow(
  reader: BitReader,
  codingLine: Uint8Array,
  referenceLine: Uint8Array,
  columns: number,
): void {
  const state: G4State = { a0: -1, isA0White: true };
  // `findB1B2` reads only the reference line and the state, so taking it after the mode is read changes nothing.
  while (!isAtEnd(reader) && applyG4Mode(readG4Mode(reader), { reader, codingLine, referenceLine, columns }, state));
}

/** One run of a one-dimensional row (make-up codes then terminating code), or `undefined` when a code is unreadable. */
function readRowRun(reader: BitReader, isWhite: boolean): number | undefined {
  let runLength = 0;
  for (;;) {
    const run = readRunCode(isWhite ? FAX_WHITE_RUN_INS : FAX_BLACK_RUN_INS, reader);
    if (run < 0) return undefined;
    runLength += run;
    if (run < 64) return runLength;
  }
}

/** Skips the bits up to and including the next set bit (the resynchronisation after an unreadable code). */
function skipToSetBit(reader: BitReader): void {
  while (reader.position < reader.sizeInBits) {
    if (reader.readBit()) return;
  }
}

/** One row in one dimension (Group 3 one-dimensional). PDFium's `FaxGet1DLine`. */
function decodeOneDimensionalRow(reader: BitReader, codingLine: Uint8Array, columns: number): void {
  let isWhite = true;
  let startPosition = 0;
  for (;;) {
    if (isAtEnd(reader)) return;
    const runLength = readRowRun(reader, isWhite);
    if (runLength === undefined) {
      skipToSetBit(reader);
      return;
    }
    if (!isWhite) fillBits(codingLine, columns, startPosition, startPosition + runLength);
    startPosition += runLength;
    if (startPosition >= columns) break;
    isWhite = !isWhite;
  }
}

/** Skips an end-of-line code (`EOL`, 12 bits, with its fill zeros), when one is there. PDFium's `FaxSkipEOL`. */
function skipEol(reader: BitReader): void {
  const startPosition = reader.position;
  while (reader.position < reader.sizeInBits) {
    if (!reader.readBit()) continue;
    if (reader.position - startPosition <= 11) reader.position = startPosition;
    return;
  }
}

/** Decodes one row into `codingLine` by the coding scheme (`K`); returns the reference line for the next one. */
function decodeRow(
  reader: BitReader,
  codingLine: Uint8Array,
  referenceLine: Uint8Array<ArrayBuffer>,
  columns: number,
  k: number,
): Uint8Array<ArrayBuffer> {
  if (k === 0) {
    decodeOneDimensionalRow(reader, codingLine, columns);
    return referenceLine;
  }
  if (k > 0 && reader.readBit()) decodeOneDimensionalRow(reader, codingLine, columns);
  else decodeTwoDimensionalRow(reader, codingLine, referenceLine, columns);
  return codingLine.slice();
}

/** Byte alignment: the zero bits up to the next byte boundary are skipped; a set bit stops alignment for good.
 *  Returns whether alignment is still on. */
function alignToByte(reader: BitReader, source: Uint8Array): boolean {
  let position = reader.position;
  const boundary = (reader.position + 7) & ~7;
  while (position < boundary) {
    if (((source[position >> 3] ?? 0) & (1 << (7 - (position % 8)))) !== 0) return false;
    position += 1;
  }
  reader.position = boundary;
  return true;
}

/** `BlackIs1`: every bit of the row inverted, so that a 1 bit is black. */
function invertRow(codingLine: Uint8Array, pitch: number): void {
  for (let index = 0; index < pitch; index += 1) codingLine[index] = ~codingLine[index]! & 0xff;
}

/** Whether the decoder takes these dimensions (the same limits as PDFium, and a byte budget of its own). */
function isAcceptedSize(columns: number, rows: number): boolean {
  if (columns <= 0 || rows <= 0 || columns > MAX_DIMENSION || rows > MAX_DIMENSION) return false;
  return computePitch(columns) * rows <= MAX_CCITT_BYTES;
}

/** Decodes a CCITT fax stream into its rows. The result has `rows` rows; a stream that ends early leaves the rest white.
 *  Returns `undefined` for a size the decoder refuses (the same limits as PDFium, and a byte budget of its own). */
export function decodeCcittFax(source: Uint8Array, options: CcittOptions): CcittImage | undefined {
  const { Columns: columns, Rows: rows } = options;
  if (!isAcceptedSize(columns, rows)) return undefined;
  const pitch = computePitch(columns);
  const bits = new Uint8Array(pitch * rows);
  const reader = new BitReader(source, source.length * 8);
  let referenceLine = new Uint8Array(pitch).fill(0xff);
  let isByteAligned = options.EncodedByteAlign;
  let decodedRows = rows;
  for (let row = 0; row < rows; row += 1) {
    skipEol(reader);
    if (isAtEnd(reader)) {
      decodedRows = row;
      break;
    }
    const codingLine = bits.subarray(row * pitch, (row + 1) * pitch);
    codingLine.fill(0xff);
    referenceLine = decodeRow(reader, codingLine, referenceLine, columns, options.K);
    if (options.EndOfLine) skipEol(reader);
    if (isByteAligned && !isAtEnd(reader)) isByteAligned = alignToByte(reader, source);
    if (options.BlackIs1) invertRow(codingLine, pitch);
  }
  // Rows the stream never reached are white: 1 bits, or 0 when BlackIs1 inverts the picture.
  bits.fill(options.BlackIs1 ? 0x00 : 0xff, decodedRows * pitch);
  return { columns, rows, pitch, bits };
}
