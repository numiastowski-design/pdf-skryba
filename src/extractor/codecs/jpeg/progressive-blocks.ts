/** The coding of one block in each kind of progressive Huffman scan (T.81 G.1.2): DC first and DC refinement
 *  (G.1.2.1), AC first and AC refinement with end-of-band runs (G.1.2.2), `Al` being the point transform. Every rule
 *  is the vendored decoder's (`decodeDCFirst`, `decodeDCSuccessive`, `decodeACFirst`, `decodeACSuccessive`), for the
 *  same coefficients on every stream, malformed ones included:
 *  - the coefficients are 16-bit (`Int16Array`): every store wraps, as there;
 *  - an index past 63 reads as zero and drops its store (a spectral end above 63, a run too long);
 *  - the end-of-band run starts again at each restart interval, the AC refinement's state does not, and its zero-run
 *    count starts again at each block;
 *  - an AC refinement symbol whose size is neither 0 nor 1 is refused.
 *  NOT here: the order of the blocks and the restarts (`scan-loop.ts`). */

import type { EntropyReader } from "./entropy-reader";
import { JpegDataError } from "./errors";
import { decodeHuffmanSymbol } from "./huffman";
import type { BlockDecoder, ScanMember } from "./scan-loop";
import { ZIGZAG_TO_NATURAL } from "./zigzag";

/** The band position of zigzag index `k` in the block at `offset`, or -1 past index 63. */
const positionOf = (offset: number, k: number): number => (k < 64 ? offset + ZIGZAG_TO_NATURAL[k]! : -1);
const read = (band: Int16Array, position: number): number => (position < 0 ? 0 : band[position]!);
function write(band: Int16Array, position: number, value: number): void {
  if (position >= 0) band[position] = value;
}

/** DC first scan: the difference, shifted left by `Al`, added to the member's prediction. */
export function dcFirstBlocks(memberCount: number, al: number): BlockDecoder {
  const predictors = new Array<number>(memberCount).fill(0);
  return {
    startInterval: () => predictors.fill(0),
    decode(reader: EntropyReader, member: ScanMember, offset: number, index: number): void {
      const size = decodeHuffmanSymbol(reader, member.dc!);
      const diff = size === 0 ? 0 : reader.receiveAndExtend(size) << al;
      predictors[index]! += diff;
      member.band[offset] = predictors[index]!;
    },
  };
}

/** DC refinement scan: one bit, ORed in at `Al`. */
export function dcRefineBlocks(al: number): BlockDecoder {
  return {
    startInterval: () => undefined,
    decode(reader: EntropyReader, member: ScanMember, offset: number): void {
      member.band[offset]! |= reader.readBit() << al;
    },
  };
}

/** AC first scan over zigzag indexes `ss..se`: values times 2^Al, runs of zeros, end-of-band runs. */
export function acFirstBlocks(ss: number, se: number, al: number): BlockDecoder {
  let endOfBandRun = 0;
  return {
    startInterval: () => (endOfBandRun = 0),
    decode(reader: EntropyReader, member: ScanMember, offset: number): void {
      if (endOfBandRun > 0) {
        endOfBandRun -= 1;
        return;
      }
      let k = ss;
      while (k <= se) {
        const symbol = decodeHuffmanSymbol(reader, member.ac!);
        const size = symbol & 15;
        const run = symbol >> 4;
        if (size === 0) {
          if (run < 15) {
            endOfBandRun = reader.receive(run) + (1 << run) - 1;
            break;
          }
          k += 16;
          continue;
        }
        k += run;
        write(member.band, positionOf(offset, k), reader.receiveAndExtend(size) * (1 << al));
        k += 1;
      }
    },
  };
}

/** The states of an AC refinement (the vendored decoder's `successiveACState`). */
const enum Refine {
  Initial = 0,
  SkipZeros = 1,
  SkipZerosThenSet = 2,
  SetNextZero = 3,
  EndOfBand = 4,
}

/** AC refinement scan over zigzag indexes `ss..se` at `Al`: correction bits for the coefficients already non-zero,
 *  new coefficients of +-1 placed after a run of zeros, end-of-band runs. */
export function acRefineBlocks(ss: number, se: number, al: number): BlockDecoder {
  let endOfBandRun = 0;
  let state: Refine = Refine.Initial;
  let nextValue = 0;
  const correct = (reader: EntropyReader, band: Int16Array, position: number, value: number): void =>
    write(band, position, value + (reader.readBit() << al) * (value < 0 ? -1 : 1));
  return {
    startInterval: () => (endOfBandRun = 0),
    decode(reader: EntropyReader, member: ScanMember, offset: number): void {
      const band = member.band;
      let run = 0;
      let k = ss;
      while (k <= se) {
        const position = positionOf(offset, k);
        const value = read(band, position);
        if (state === Refine.Initial) {
          const symbol = decodeHuffmanSymbol(reader, member.ac!);
          const size = symbol & 15;
          run = symbol >> 4;
          if (size === 0) {
            if (run < 15) {
              endOfBandRun = reader.receive(run) + (1 << run);
              state = Refine.EndOfBand;
            } else {
              run = 16;
              state = Refine.SkipZeros;
            }
          } else {
            if (size !== 1) throw new JpegDataError("invalid-huffman-code");
            nextValue = reader.receiveAndExtend(size);
            state = run !== 0 ? Refine.SkipZerosThenSet : Refine.SetNextZero;
          }
          continue;
        }
        if (value !== 0) correct(reader, band, position, value);
        else if (state === Refine.SkipZeros || state === Refine.SkipZerosThenSet) {
          run -= 1;
          if (run === 0) state = state === Refine.SkipZerosThenSet ? Refine.SetNextZero : Refine.Initial;
        } else if (state === Refine.SetNextZero) {
          write(band, position, nextValue << al);
          state = Refine.Initial;
        }
        k += 1;
      }
      if (state === Refine.EndOfBand) {
        endOfBandRun -= 1;
        if (endOfBandRun === 0) state = Refine.Initial;
      }
    },
  };
}
