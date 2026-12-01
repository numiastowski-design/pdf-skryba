/** The output rows of a decode: each component's lines resampled to the output size and interleaved, one byte per
 *  component per pixel. The rule is jpeg-js's (its `getData`, kept from the decoder ours replaced): the sample of
 *  output pixel (x, y) in a component is line `0 | (y * (V / Vmax) * (H / outH))`, column
 *  `0 | (x * (H / Hmax) * (W / outW))`, the products taken left to right in floating point. No filtering here: a
 *  component subsampled by two comes already upsampled (`fancy-upsampling.ts`), any other subsampled component is
 *  replicated, a smaller output drops samples.
 *  Decides: which rows can be written once some lines are decoded (a ring keeps only the newest lines), and the
 *  refusal when a row needs a line no longer or not yet held when the decode ends.
 *  NOT here: the decoding of the lines (`component-lines.ts`). */

import { JpegNotHandledError } from "./errors";

/** Lines of samples the emitter reads: `ComponentLines`, or a component upsampled on the fly (`fancy-upsampling.ts`). */
export interface LineSource {
  readonly width: number;
  readonly lines: Uint8Array;
  /** The newest `capacity` lines are readable. */
  readonly capacity: number;
  /** The lines available so far, from the top. */
  readonly written: number;
  offsetOf(line: number): number;
}

export interface ResampleSource {
  readonly lines: LineSource;
  /** H / Hmax of the component. */
  readonly scaleX: number;
  /** V / Vmax of the component. */
  readonly scaleY: number;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

export class RowEmitter {
  /** The output rows written so far, from the top. */
  rowsEmitted = 0;
  private readonly columns: Int32Array[];
  private readonly rowLines: Int32Array;
  private readonly scaleY: number;

  constructor(
    private readonly sources: readonly ResampleSource[],
    image: Size,
    private readonly out: Size,
    private readonly output: Uint8Array,
  ) {
    const scaleX = image.width / out.width;
    this.scaleY = image.height / out.height;
    this.columns = sources.map((source) => {
      const columns = new Int32Array(out.width);
      for (let x = 0; x < out.width; x += 1) {
        const column = 0 | (x * source.scaleX * scaleX);
        // Past the line jpeg-js read `undefined`, not a throw: not reproduced, refused instead.
        if (column >= source.lines.width) throw new JpegNotHandledError("resampling-window");
        columns[x] = column;
      }
      return columns;
    });
    this.rowLines = new Int32Array(sources.length);
  }

  /** Writes every next row whose lines are all decoded. */
  emitReady(): void {
    while (this.rowsEmitted < this.out.height) {
      if (!this.locateRow(this.rowsEmitted)) return;
      this.writeRow(this.rowsEmitted);
      this.rowsEmitted += 1;
    }
  }

  /** Writes the rows left; refused when one of them lacks a line. */
  finish(): void {
    this.emitReady();
    if (this.rowsEmitted < this.out.height) throw new JpegNotHandledError("resampling-window");
  }

  /** Whether row `y`'s line of every component is decoded (its offsets then in `rowLines`). Refused when a line is
   *  already dropped from a ring. */
  private locateRow(y: number): boolean {
    for (let index = 0; index < this.sources.length; index += 1) {
      const source = this.sources[index]!;
      const line = 0 | (y * source.scaleY * this.scaleY);
      if (line >= source.lines.written) return false;
      if (line < source.lines.written - source.lines.capacity) throw new JpegNotHandledError("resampling-window");
      this.rowLines[index] = source.lines.offsetOf(line);
    }
    return true;
  }

  private writeRow(y: number): void {
    const count = this.sources.length;
    const rowStart = y * this.out.width * count;
    for (let index = 0; index < count; index += 1) {
      const samples = this.sources[index]!.lines.lines;
      const columns = this.columns[index]!;
      const lineStart = this.rowLines[index]!;
      let target = rowStart + index;
      for (let x = 0; x < this.out.width; x += 1) {
        this.output[target] = samples[lineStart + columns[x]!]!;
        target += count;
      }
    }
  }
}
