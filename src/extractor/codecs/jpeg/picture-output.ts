/** The output of a decode: each component's decoded lines, and the output rows resampled from them.
 *  Decides: the shape of the lines kept (a ring of two units when the first scan holds every component, so rows are
 *  written as the scan goes and the peak memory is the output plus a few block rows; a plane per component otherwise),
 *  and the hand-over of each unit's coefficients to the lines.
 *  NOT here: the decoding of the coefficients (`baseline-scan.ts`), the resampling rule (`resample.ts`). */

import { ComponentLines } from "./component-lines";
import type { Frame, FrameComponent } from "./frame";
import { createInverseDct } from "./inverse-dct";
import { RowEmitter } from "./resample";

export interface UnitMember {
  readonly component: FrameComponent;
  /** The component's position in the frame. */
  readonly index: number;
  readonly quantization: Int32Array;
  /** The coefficients of the unit: cleared once written. */
  readonly band: Int16Array;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

export class PictureOutput {
  readonly data: Uint8Array;
  private readonly lines: ComponentLines[];
  private readonly emitter: RowEmitter;
  private readonly inverse = createInverseDct();

  constructor(
    frame: Frame,
    /** Whether every component comes in the first scan: the rows are then written unit by unit. */
    private readonly streaming: boolean,
    out: Size,
  ) {
    // A unit is a block row in a one-component frame, V block rows otherwise; two units are held.
    const unitLines = (component: FrameComponent) => 8 * (frame.components.length === 1 ? 1 : component.v);
    this.lines = frame.components.map((component) =>
      streaming ? ComponentLines.ring(component, 2 * unitLines(component)) : ComponentLines.plane(component),
    );
    this.data = new Uint8Array(out.width * out.height * frame.components.length);
    const sources = frame.components.map((component, index) => ({
      lines: this.lines[index]!,
      scaleX: component.h / frame.maxH,
      scaleY: component.v / frame.maxV,
    }));
    this.emitter = new RowEmitter(sources, frame, out, this.data);
  }

  /** Writes unit `unit` of a scan (a block row when `single`, an MCU row otherwise), clears the bands, and writes the
   *  output rows it completes. */
  writeUnit(members: readonly UnitMember[], unit: number, single: boolean): void {
    for (const member of members) {
      const rows = single ? 1 : member.component.v;
      const lines = this.lines[member.index]!;
      lines.writeBand(member.band, unit * rows, rows, member.component, member.quantization, this.inverse);
      member.band.fill(0);
    }
    if (this.streaming) this.emitter.emitReady();
  }

  /** The output, every row written; refused when a row lacks its lines. */
  finish(): Uint8Array {
    this.emitter.finish();
    return this.data;
  }
}
