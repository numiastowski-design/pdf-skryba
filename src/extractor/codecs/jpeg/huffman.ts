/** The Huffman decoding tables of a JPEG (T.81 Annex C, and F.2.2.3 DECODE with MAXCODE, VALPTR, MINCODE).
 *  Decides: the canonical codes a DHT table defines, and the refusal of a table whose codes fill the whole code space.
 *  T.81 C forbids the all-ones codes, so a conforming table never fills it; the vendored decoder throws on such a table
 *  ("Could not recreate Huffman Table": its tree builder runs out of nodes exactly when the code space is full), and so
 *  do we, for the same verdict.
 *  NOT here: reading the DHT segment (`segments.ts`), the bits (`entropy-reader.ts`). */

import type { EntropyReader } from "./entropy-reader";
import { JpegDataError } from "./errors";

export interface HuffmanTable {
  /** Index 1..16: the largest code of that length, or -1 when the table has none of that length. */
  readonly maxCode: Int32Array;
  /** Index 1..16: the position in `values` of the first code of that length, less that code. */
  readonly valueOffset: Int32Array;
  readonly values: Uint8Array;
}

/** The decoding table of the codes `counts` (the number of codes of each length 1..16) give to `values`. */
export function buildHuffmanTable(counts: Uint8Array, values: Uint8Array): HuffmanTable {
  const maxCode = new Int32Array(18).fill(-1);
  const valueOffset = new Int32Array(18);
  // The code space used, in units of 2^-16 (Kraft's sum); full at 2^16.
  let used = 0;
  let code = 0;
  let index = 0;
  for (let length = 1; length <= 16; length += 1) {
    const count = counts[length - 1] ?? 0;
    used += count * 2 ** (16 - length);
    if (count > 0) {
      valueOffset[length] = index - code;
      code += count;
      maxCode[length] = code - 1;
      index += count;
    }
    code <<= 1;
  }
  if (used >= 2 ** 16) throw new JpegDataError("huffman-table-full");
  return { maxCode, valueOffset, values };
}

/** The next symbol of the coded data. Refused when no code of the table matches within 16 bits. */
export function decodeHuffmanSymbol(reader: EntropyReader, table: HuffmanTable): number {
  let code = 0;
  for (let length = 1; length <= 16; length += 1) {
    code = (code << 1) | reader.readBit();
    if (code <= table.maxCode[length]!) return table.values[table.valueOffset[length]! + code] ?? 0;
  }
  throw new JpegDataError("invalid-huffman-code");
}
