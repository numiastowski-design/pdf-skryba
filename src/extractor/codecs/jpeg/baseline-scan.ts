/** The decoding of one sequential (baseline or extended) Huffman scan: T.81 F.2.2 for the coefficients of each block,
 *  A.2 for the order of the blocks, E.2.4 and F.2.2.5 for the restart intervals.
 *  Decides: the order of the blocks, the prediction of the DC coefficients, the restart markers, and the end of the
 *  scan. Every rule is the vendored decoder's (its `decodeScan` with `decodeBaseline`), for the same coefficients and
 *  the same verdicts on a malformed stream:
 *  - a one-component scan counts its blocks over the component's visible blocks per line and does not stop at the
 *    last block within an interval: a block row past the MCU grid is refused;
 *  - after the last MCU, bytes are skipped up to the next marker; after an interval, the marker must follow at once;
 *  - a restart marker of any number continues the scan, any other marker ends it, wherever the scan is;
 *  - a coefficient index past 63 (a run too long) is decoded and dropped.
 *  The coefficients of a unit (an MCU row, or a block row for a one-component scan) go to each member's band, then
 *  `onUnit` takes them; nothing of the whole picture is kept here.
 *  NOT here: the bits (`entropy-reader.ts`), the codes (`huffman.ts`), the transform (`inverse-dct.ts`). */

import { EntropyReader } from "./entropy-reader";
import { JpegDataError } from "./errors";
import type { Frame, FrameComponent } from "./frame";
import { decodeHuffmanSymbol, type HuffmanTable } from "./huffman";
import { ZIGZAG_TO_NATURAL } from "./zigzag";

export interface ScanMember {
  readonly component: FrameComponent;
  readonly dc: HuffmanTable;
  readonly ac: HuffmanTable;
  /** The coefficients of the unit being decoded, natural order: `V` block rows (one for a one-component scan) of
   *  `blocksPerLineForMcu` blocks. Zero at the start of each unit: `onUnit` clears it. */
  readonly band: Int16Array;
}

export interface ScanResult {
  /** The offset of the marker that ended the scan. */
  readonly offset: number;
  /** The units handed to `onUnit`, from the first. */
  readonly unitsCompleted: number;
}

const RST0 = 0xffd0;
const RST7 = 0xffd7;

/** One block's coefficients into `band` at `offset`; `predictors[index]` carries the DC prediction (a plain number,
 *  stored wrapped to 16 bits, as there). */
function decodeBlock(
  reader: EntropyReader,
  member: ScanMember,
  offset: number,
  predictors: number[],
  index: number,
): void {
  const band = member.band;
  const size = decodeHuffmanSymbol(reader, member.dc);
  const diff = size === 0 ? 0 : reader.receiveAndExtend(size);
  predictors[index]! += diff;
  band[offset] = predictors[index]!;
  let k = 1;
  while (k < 64) {
    const symbol = decodeHuffmanSymbol(reader, member.ac);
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
}

/** Decodes the scan whose coded data starts at `offset`. `resetInterval` is the DRI value in force (absent or 0: none). */
export function decodeBaselineScan(
  data: Uint8Array,
  offset: number,
  frame: Frame,
  members: readonly ScanMember[],
  resetInterval: number | undefined,
  onUnit: (unit: number) => void,
): ScanResult {
  const reader = new EntropyReader(data, offset);
  const predictors = members.map(() => 0);
  const single = members.length === 1;
  const first = members[0]!.component;
  const expected = single ? first.blocksPerLine * first.blocksPerColumn : frame.mcusPerLine * frame.mcusPerColumn;
  const interval = resetInterval || expected;
  let unitsCompleted = 0;
  let mcu = 0;

  const decodeSingle = (): void => {
    const blockRow = (mcu / first.blocksPerLine) | 0;
    const column = mcu % first.blocksPerLine;
    if (blockRow >= first.blocksPerColumnForMcu) throw new JpegDataError("block-outside-frame");
    decodeBlock(reader, members[0]!, 64 * column, predictors, 0);
    if (column === first.blocksPerLine - 1) onUnit(unitsCompleted++);
  };
  const decodeInterleaved = (): void => {
    const mcuColumn = mcu % frame.mcusPerLine;
    members.forEach((member, index) => {
      const { h, v, blocksPerLineForMcu } = member.component;
      for (let row = 0; row < v; row += 1)
        for (let column = 0; column < h; column += 1)
          decodeBlock(reader, member, 64 * (row * blocksPerLineForMcu + mcuColumn * h + column), predictors, index);
    });
    if (mcuColumn === frame.mcusPerLine - 1) onUnit(unitsCompleted++);
  };

  while (mcu < expected) {
    predictors.fill(0);
    for (let n = 0; n < interval; n += 1) {
      if (single) decodeSingle();
      else decodeInterleaved();
      mcu += 1;
      if (!single && mcu === expected) break;
    }
    if (mcu === expected) reader.offset = nextMarkerOffset(data, reader.offset);
    reader.discardBits();
    const marker = ((data[reader.offset] ?? 0) << 8) | (data[reader.offset + 1] ?? 0);
    if (marker < 0xff00) throw new JpegDataError("marker-not-found");
    if (marker < RST0 || marker > RST7) break;
    reader.offset += 2;
  }
  return { offset: reader.offset, unitsCompleted };
}

/** The offset of the next marker (0xff then anything but 0) from `offset`, moving at least one byte, and stopping two
 *  bytes before the end: the vendored decoder's skip of the bytes after a scan's last MCU. */
function nextMarkerOffset(data: Uint8Array, offset: number): number {
  let position = offset;
  do {
    if (data[position] === 0xff && data[position + 1] !== 0x00) break;
    position += 1;
  } while (position < data.length - 2);
  return position;
}
