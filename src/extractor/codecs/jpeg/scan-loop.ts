/** The loop of one Huffman scan, sequential or progressive: T.81 A.2 for the order of the blocks, E.2.4 and F.2.2.5
 *  for the restart intervals, B.2.5 for the end of the scan. The coding of each block is a `BlockDecoder`'s
 *  (`sequential-block.ts`, `progressive-blocks.ts`).
 *  Decides: the order of the blocks, where each block's coefficients go, the restart markers, and the end of the scan.
 *  Every rule is the vendored decoder's (its `decodeScan`), for the same coefficients and the same verdicts on a
 *  malformed stream:
 *  - a one-component scan counts its blocks over the component's visible blocks per line and does not stop at the
 *    last block within an interval: a block row past the MCU grid is refused;
 *  - after the last MCU, bytes are skipped up to the next marker; after an interval, the marker must follow at once;
 *  - a restart marker of any number continues the scan, any other marker ends it, wherever the scan is.
 *  Two places for the coefficients: a band holding one unit (an MCU row, or a block row for a one-component scan),
 *  handed to `onUnit` when complete, for a sequential picture written as it is decoded; or the coefficients of the
 *  whole picture (`wholePicture`), for a progressive one, whose scans each refine every block.
 *  NOT here: the bits (`entropy-reader.ts`), the codes (`huffman.ts`), the transform (`inverse-dct.ts`). */

import { EntropyReader } from "./entropy-reader";
import { JpegDataError } from "./errors";
import type { Frame, FrameComponent } from "./frame";
import type { HuffmanTable } from "./huffman";

export interface ScanMember {
  readonly component: FrameComponent;
  /** The tables the scan names; a progressive scan uses only one of them (or none, a DC refinement). */
  readonly dc: HuffmanTable | undefined;
  readonly ac: HuffmanTable | undefined;
  /** Natural-order coefficients, rows of `blocksPerLineForMcu` blocks: the unit being decoded (`V` block rows, one
   *  for a one-component scan; zero at its start, `onUnit` clears it), or the whole MCU grid (`wholePicture`). */
  readonly band: Int16Array;
}

/** The coding of the blocks of one scan. */
export interface BlockDecoder {
  /** At the start of each restart interval (and of the scan): predictions and end-of-band runs start again. */
  startInterval(): void;
  /** One block of member `index` into its band at `offset`. */
  decode(reader: EntropyReader, member: ScanMember, offset: number, index: number): void;
}

export interface ScanResult {
  /** The offset of the marker that ended the scan. */
  readonly offset: number;
  /** The units handed to `onUnit`, from the first. */
  readonly unitsCompleted: number;
}

export interface ScanPlan {
  readonly frame: Frame;
  readonly members: readonly ScanMember[];
  /** The DRI value in force (absent or 0: none). */
  readonly resetInterval: number | undefined;
  readonly blocks: BlockDecoder;
  /** Whether the bands hold the whole MCU grid (progressive) rather than one unit. */
  readonly wholePicture: boolean;
  readonly onUnit: (unit: number) => void;
}

const RST0 = 0xffd0;
const RST7 = 0xffd7;

/** Decodes the scan whose coded data starts at `offset`. */
export function decodeScan(data: Uint8Array, offset: number, plan: ScanPlan): ScanResult {
  const { frame, members, blocks, wholePicture, onUnit } = plan;
  const reader = new EntropyReader(data, offset);
  const single = members.length === 1;
  const first = members[0]!.component;
  const expected = single ? first.blocksPerLine * first.blocksPerColumn : frame.mcusPerLine * frame.mcusPerColumn;
  const interval = plan.resetInterval || expected;
  let unitsCompleted = 0;
  let mcu = 0;

  const decodeSingle = (): void => {
    const blockRow = (mcu / first.blocksPerLine) | 0;
    const column = mcu % first.blocksPerLine;
    if (blockRow >= first.blocksPerColumnForMcu) throw new JpegDataError("block-outside-frame");
    const row = wholePicture ? blockRow : 0;
    blocks.decode(reader, members[0]!, 64 * (row * first.blocksPerLineForMcu + column), 0);
    if (column === first.blocksPerLine - 1) onUnit(unitsCompleted++);
  };
  const decodeInterleaved = (): void => {
    const mcuRow = (mcu / frame.mcusPerLine) | 0;
    const mcuColumn = mcu % frame.mcusPerLine;
    members.forEach((member, index) => {
      const { h, v, blocksPerLineForMcu } = member.component;
      const firstRow = wholePicture ? mcuRow * v : 0;
      for (let row = 0; row < v; row += 1)
        for (let column = 0; column < h; column += 1)
          blocks.decode(reader, member, 64 * ((firstRow + row) * blocksPerLineForMcu + mcuColumn * h + column), index);
    });
    if (mcuColumn === frame.mcusPerLine - 1) onUnit(unitsCompleted++);
  };

  while (mcu < expected) {
    blocks.startInterval();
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
