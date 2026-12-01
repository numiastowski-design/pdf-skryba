/** The decoded sample lines of one component (T.81 A.1.1: a component is a rectangular array of samples).
 *  Decides: where the samples of a band of coefficient blocks go, and how many lines are kept. The width is the
 *  component's visible blocks times 8, as the vendored decoder's lines are; the blocks of the MCU padding (to the right
 *  and below) are decoded but never written. Two shapes:
 *  - a plane holds every line, for a picture whose components come in separate scans (resampled once all are read);
 *  - a ring holds the last `capacity` lines, for a picture whose single scan holds every component (resampled band by
 *    band, so the memory is a few block rows, not the picture).
 *  NOT here: the transform of a block (`inverse-dct.ts`), the output rows (`resample.ts`). */

import type { FrameComponent } from "./frame";
import type { InverseDct } from "./inverse-dct";

export class ComponentLines {
  readonly width: number;
  readonly lines: Uint8Array;
  /** The lines decoded so far, from the top: line `written` is the next to come. */
  written = 0;
  private readonly block = new Uint8Array(64);

  private constructor(
    component: FrameComponent,
    /** The lines held: the newest `capacity` lines are readable. */
    readonly capacity: number,
  ) {
    this.width = component.blocksPerLine * 8;
    this.lines = new Uint8Array(this.width * capacity);
  }

  /** Every line of the component. */
  static plane(component: FrameComponent): ComponentLines {
    return new ComponentLines(component, component.blocksPerColumn * 8);
  }

  /** The last `capacity` lines of the component. */
  static ring(component: FrameComponent, capacity: number): ComponentLines {
    return new ComponentLines(component, capacity);
  }

  /** Where line `line` starts in `lines`. */
  offsetOf(line: number): number {
    return (line % this.capacity) * this.width;
  }

  /** Writes `blockRows` rows of blocks from `band` (each row `blocksPerLineForMcu` blocks of 64 coefficients), the
   *  first being block row `firstBlockRow` of the component. Rows below the picture are skipped. */
  writeBand(
    band: Int16Array,
    firstBlockRow: number,
    blockRows: number,
    component: FrameComponent,
    quantization: Int32Array,
    inverse: InverseDct,
  ): void {
    for (let row = 0; row < blockRows; row += 1) {
      const blockRow = firstBlockRow + row;
      if (blockRow >= component.blocksPerColumn) return;
      for (let column = 0; column < component.blocksPerLine; column += 1) {
        inverse(band, 64 * (row * component.blocksPerLineForMcu + column), quantization, this.block);
        this.placeBlock(blockRow, column);
      }
      this.written = (blockRow + 1) * 8;
    }
  }

  private placeBlock(blockRow: number, column: number): void {
    for (let y = 0; y < 8; y += 1) {
      const start = this.offsetOf(blockRow * 8 + y) + column * 8;
      this.lines.set(this.block.subarray(y * 8, y * 8 + 8), start);
    }
  }
}
