/** The output of a decode: each component's decoded lines, and the output rows resampled from them, rendered as
 *  libjpeg renders them: its accurate integer inverse DCT (`inverse-dct-islow.ts`) and its triangle-filter upsampling
 *  of a component subsampled by two (`fancy-upsampling.ts`).
 *  Decides: the shape of the lines kept (a ring of two units when the first scan holds every component, so rows are
 *  written as the scan goes and the peak memory is the output plus a few block rows; a plane per component otherwise),
 *  and the hand-over of each unit's coefficients to the lines.
 *  NOT here: the decoding of the coefficients (`scan-loop.ts`, `progressive-picture.ts`), the resampling rule (`resample.ts`). */

import { ComponentLines } from "./component-lines";
import { UpsampledLines } from "./fancy-upsampling";
import type { Frame, FrameComponent } from "./frame";
import { createIslowInverseDct, type InverseDct } from "./inverse-dct-islow";
import { RowEmitter, type ResampleSource } from "./resample";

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
  private readonly inverse: InverseDct = createIslowInverseDct();

  constructor(
    private readonly frame: Frame,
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
    const sources = frame.components.map((component, index) => sourceOf(frame, component, this.lines[index]!));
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

  /** Writes a whole picture whose coefficients are all decoded (a progressive frame), unit by unit, leaving the
   *  coefficients as they are: each `band` holds a component's whole MCU grid. Rows are written as their units are,
   *  so with a streaming output only a ring of lines is kept. */
  writeWholePicture(members: readonly UnitMember[]): void {
    const single = this.frame.components.length === 1;
    const units = single ? this.frame.components[0]!.blocksPerColumn : this.frame.mcusPerColumn;
    for (let unit = 0; unit < units; unit += 1) {
      for (const member of members) {
        const { component } = member;
        const rows = single ? 1 : component.v;
        const band = member.band.subarray(64 * unit * rows * component.blocksPerLineForMcu);
        this.lines[member.index]!.writeBand(band, unit * rows, rows, component, member.quantization, this.inverse);
      }
      if (this.streaming) this.emitter.emitReady();
    }
  }

  /** The output, every row written; refused when a row lacks its lines. */
  finish(): Uint8Array {
    this.emitter.finish();
    return this.data;
  }
}

/** What the emitter reads for a component: for a component subsampled by exactly two horizontally (and by one or two
 *  vertically) whose real width exceeds 2 samples, libjpeg-turbo's condition for its fancy upsampling
 *  (`jinit_upsampler`), the component upsampled to full resolution; otherwise its lines as decoded, replicated by the
 *  emitter. NOT libjpeg-turbo's rendering for a component subsampled by two VERTICALLY only (4:4:0): libjpeg-turbo
 *  filters it too (`h1v2_fancy_upsample`), we replicate it; measured 01/12/2026 on a built 40 x 24 picture, 1 554 of
 *  2 880 component bytes differ. No JPEG of the repository nor of the 260-file corpus has that sampling. */
function sourceOf(frame: Frame, component: FrameComponent, lines: ComponentLines): ResampleSource {
  const plain = { lines, scaleX: component.h / frame.maxH, scaleY: component.v / frame.maxV };
  if (component.h * 2 !== frame.maxH) return plain;
  const vertical = component.v * 2 === frame.maxV;
  if (!vertical && component.v !== frame.maxV) return plain;
  const sourceWidth = Math.ceil((frame.width * component.h) / frame.maxH);
  const sourceHeight = Math.ceil((frame.height * component.v) / frame.maxV);
  if (sourceWidth <= 2) return plain;
  return { lines: new UpsampledLines(lines, frame.width, sourceWidth, sourceHeight, vertical), scaleX: 1, scaleY: 1 };
}
