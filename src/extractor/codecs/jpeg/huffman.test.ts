/** The Huffman decoding tables (T.81 C.2 and F.2.2.3): built from the 16 code-length counts and the symbol values of a
 *  DHT segment, canonical codes in order of length. */
import { describe, expect, it } from "vitest";

import { EntropyReader } from "./entropy-reader";
import { JpegDataError } from "./errors";
import { buildHuffmanTable, decodeHuffmanSymbol } from "./huffman";

const counts = (byLength: Record<number, number>): Uint8Array =>
  Uint8Array.from({ length: 16 }, (_, index) => byLength[index + 1] ?? 0);

describe("the Huffman tables", () => {
  // Two codes of length 2 (00, 01) and two of length 3 (100, 101): the canonical assignment of T.81 C.2.
  const table = buildHuffmanTable(counts({ 2: 2, 3: 2 }), Uint8Array.from([7, 9, 11, 13]));

  it("decodes each canonical code to its symbol", () => {
    // 00 01 100 101 then padding: 0001_1001 01xx_xxxx
    const reader = new EntropyReader(Uint8Array.from([0b0001_1001, 0b0100_0000]), 0);
    expect([1, 2, 3, 4].map(() => decodeHuffmanSymbol(reader, table))).toEqual([7, 9, 11, 13]);
  });

  it("refuses a code the table does not hold", () => {
    // 11...: no code starts with 11.
    const reader = new EntropyReader(Uint8Array.from([0b1100_0000, 0, 0]), 0);
    expect(() => decodeHuffmanSymbol(reader, table)).toThrow(JpegDataError);
  });

  it("refuses a table that fills the whole code space, as the vendored decoder does", () => {
    // Two codes of length 1 use every code, the all-ones one included, which T.81 C forbids: the vendored decoder
    // throws on it ("Could not recreate Huffman Table").
    expect(() => buildHuffmanTable(counts({ 1: 2 }), Uint8Array.from([1, 2]))).toThrow(JpegDataError);
  });

  it("accepts a table that leaves the all-ones code unused", () => {
    expect(() => buildHuffmanTable(counts({ 1: 1, 2: 1 }), Uint8Array.from([1, 2]))).not.toThrow();
  });
});
