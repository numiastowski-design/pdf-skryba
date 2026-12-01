/** The coding of one block of a sequential Huffman scan (T.81 F.2.2.1 DC difference, F.2.2.2 AC run-length), as the
 *  vendored decoder's `decodeBaseline` reads it: the DC prediction is a plain number, stored wrapped to 16 bits; a
 *  coefficient index past 63 (a run too long) is decoded and dropped; only the non-zero coefficients are written (the
 *  band starts at zero).
 *  NOT here: the order of the blocks and the restarts (`scan-loop.ts`). */

import type { EntropyReader } from "./entropy-reader";
import { decodeHuffmanSymbol } from "./huffman";
import type { BlockDecoder, ScanMember } from "./scan-loop";
import { ZIGZAG_TO_NATURAL } from "./zigzag";

export function sequentialBlocks(memberCount: number): BlockDecoder {
  const predictors = new Array<number>(memberCount).fill(0);
  return {
    startInterval: () => predictors.fill(0),
    decode(reader: EntropyReader, member: ScanMember, offset: number, index: number): void {
      const band = member.band;
      const size = decodeHuffmanSymbol(reader, member.dc!);
      const diff = size === 0 ? 0 : reader.receiveAndExtend(size);
      predictors[index]! += diff;
      band[offset] = predictors[index]!;
      let k = 1;
      while (k < 64) {
        const symbol = decodeHuffmanSymbol(reader, member.ac!);
        const magnitude = symbol & 15;
        const run = symbol >> 4;
        if (magnitude === 0) {
          if (run < 15) break;
          k += 16;
          continue;
        }
        k += run;
        const value = reader.receiveAndExtend(magnitude);
        if (k < 64) band[offset + ZIGZAG_TO_NATURAL[k]!] = value;
        k += 1;
      }
    },
  };
}
