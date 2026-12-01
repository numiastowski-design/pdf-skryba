/** The bit reader of a JPEG entropy-coded segment (T.81 F.2.2.4 NEXTBIT, F.2.2.1 RECEIVE and EXTEND).
 *  Decides: the order of the bits (most significant first), the stuffed zero after 0xff, the refusal of a marker inside
 *  the data, and the bits past the end of the bytes, which read as zeros. That last rule is the vendored decoder's (it
 *  reads `undefined` there and its bit operations turn it into 0): kept, so a stream cut short decodes, or fails, as
 *  it does there.
 *  NOT here: the Huffman codes (`huffman.ts`), the restart markers (`baseline-scan.ts`). */

import { JpegDataError } from "./errors";

export class EntropyReader {
  private bits = 0;
  private count = 0;

  constructor(
    private readonly data: Uint8Array,
    /** The next byte to read. Past the end of `data` once the reader has read zeros there. */
    public offset: number,
  ) {}

  readBit(): number {
    if (this.count > 0) {
      this.count -= 1;
      return (this.bits >> this.count) & 1;
    }
    const byte = this.data[this.offset] ?? 0;
    this.offset += 1;
    this.bits = byte;
    if (byte === 0xff) {
      const next = this.data[this.offset] ?? 0;
      this.offset += 1;
      if (next !== 0) throw new JpegDataError("unexpected-marker");
    }
    this.count = 7;
    return byte >>> 7;
  }

  /** `length` bits as an unsigned number, most significant first (RECEIVE). The 32-bit wrap of a length above 31 is
   *  the vendored decoder's, kept. */
  receive(length: number): number {
    let value = 0;
    for (let left = length; left > 0; left -= 1) value = (value << 1) | this.readBit();
    return value;
  }

  /** `length` bits extended to a signed value (RECEIVE then EXTEND). The shifts are JavaScript's, counted modulo 32,
   *  as in the vendored decoder: they only matter for a symbol no conforming table holds. */
  receiveAndExtend(length: number): number {
    const value = this.receive(length);
    if (value >= 1 << (length - 1)) return value;
    return value + (-1 << length) + 1;
  }

  /** Drops the bits left in the current byte: the next read starts on a byte boundary (before a marker). */
  discardBits(): void {
    this.count = 0;
  }
}
