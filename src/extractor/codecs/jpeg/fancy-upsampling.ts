/** Optional "fancy" upsampling of a component subsampled by two, as libjpeg-turbo does it (jdsample.c,
 *  `h2v1_fancy_upsample` and `h2v2_fancy_upsample`; T.81 leaves upsampling to the decoder): a triangle filter, each
 *  output sample 3/4 of the nearer input and 1/4 of the farther, with libjpeg's alternating rounding (+1/+2 for h2v1,
 *  +8/+7 for h2v2). OFF by default: the default is the vendored decoder's replication (`resample.ts`), which the parity
 *  gate holds. Chosen by the `upsampling: "fancy"` option.
 *  - `UpsampledLines` presents a component as full-resolution lines, computed one at a time from its decoded lines;
 *    libjpeg's context rows are reproduced: above the first line, the first; below the last real line (not the MCU
 *    padding), the last.
 *  NOT here: which components are upsampled so (`picture-output.ts`). */

import type { ComponentLines } from "./component-lines";
import { JpegNotHandledError } from "./errors";

/** One output line of width `outWidth` from `width` input samples at `lines[offset..]`: h2v1 when `neighbour` is
 *  undefined, h2v2 otherwise (`neighbour[neighbourOffset..]` the nearer line above or below). `width` is at least 2. */
export function upsampleH2(
  lines: Uint8Array,
  offset: number,
  neighbour: Uint8Array | undefined,
  neighbourOffset: number,
  width: number,
  out: Uint8Array,
  outWidth: number,
): void {
  const full = new Uint8Array(2 * width);
  if (neighbour === undefined) {
    full[0] = lines[offset]!;
    for (let i = 0; i < width; i += 1) {
      const centre = 3 * lines[offset + i]!;
      if (i > 0) full[2 * i] = (centre + lines[offset + i - 1]! + 1) >> 2;
      if (i < width - 1) full[2 * i + 1] = (centre + lines[offset + i + 1]! + 2) >> 2;
    }
    full[2 * width - 1] = lines[offset + width - 1]!;
  } else {
    const sum = (i: number) => 3 * lines[offset + i]! + neighbour[neighbourOffset + i]!;
    full[0] = (sum(0) * 4 + 8) >> 4;
    for (let i = 0; i < width; i += 1) {
      const centre = 3 * sum(i);
      if (i > 0) full[2 * i] = (centre + sum(i - 1) + 8) >> 4;
      if (i < width - 1) full[2 * i + 1] = (centre + sum(i + 1) + 7) >> 4;
    }
    full[2 * width - 1] = (sum(width - 1) * 4 + 7) >> 4;
  }
  out.set(full.subarray(0, outWidth));
}

/** A component subsampled by two horizontally (and vertically when `vertical`), seen as full-resolution lines of the
 *  picture's width. Same shape as `ComponentLines` for the row emitter: `written`, `capacity`, `offsetOf`, `lines`. */
export class UpsampledLines {
  readonly lines: Uint8Array;
  /** No ring of its own: `offsetOf` checks that the source still holds the lines it needs. */
  readonly capacity = Number.POSITIVE_INFINITY;
  private computed = -1;

  constructor(
    private readonly source: ComponentLines,
    readonly width: number,
    /** The component's real samples per line and lines (`ceil(X * H / Hmax)`, `ceil(Y * V / Vmax)`). */
    private readonly sourceWidth: number,
    private readonly sourceHeight: number,
    private readonly vertical: boolean,
  ) {
    this.lines = new Uint8Array(width);
  }

  /** The full-resolution lines computable from the source lines decoded so far. */
  get written(): number {
    const decoded = this.source.written;
    if (!this.vertical) return Math.min(decoded, this.sourceHeight);
    if (decoded >= this.sourceHeight) return 2 * this.sourceHeight;
    return Math.max(0, 2 * decoded - 1);
  }

  /** Computes full-resolution line `line` into `lines`; its offset there is 0. */
  offsetOf(line: number): number {
    if (line === this.computed) return 0;
    const row = this.vertical ? line >> 1 : line;
    const near = this.vertical ? Math.min(this.sourceHeight - 1, Math.max(0, line & 1 ? row + 1 : row - 1)) : row;
    const oldest = this.source.written - this.source.capacity;
    if (Math.min(row, near) < oldest) throw new JpegNotHandledError("resampling-window");
    const samples = this.source.lines;
    const neighbour = this.vertical ? samples : undefined;
    upsampleH2(
      samples,
      this.source.offsetOf(row),
      neighbour,
      this.source.offsetOf(near),
      this.sourceWidth,
      this.lines,
      this.width,
    );
    this.computed = line;
    return 0;
  }
}
