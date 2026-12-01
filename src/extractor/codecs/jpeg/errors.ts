/** The two refusals of our JPEG decoder, with messages we compose (no upstream text, no content of the picture).
 *  - `JpegNotHandledError`: the stream uses something this decoder does not decode (a progressive or arithmetic-coded
 *    frame, a precision other than 8 bits, a layout of scans it does not take). The caller hands such a stream to the
 *    vendored decoder.
 *  - `JpegDataError`: the stream is malformed in a way the vendored decoder refuses too, or a safety limit bites. The
 *    caller may still ask the vendored decoder, which then refuses it itself. */

export type JpegNotHandledReason =
  | "frame-type"
  | "progressive"
  | "precision"
  | "component-count"
  | "duplicate-component"
  | "unknown-marker"
  | "multiple-frames"
  | "scan-before-frame"
  | "scan-layout"
  | "missing-table"
  | "table-redefined"
  | "no-scan"
  | "adobe-marker-missing"
  | "output-size"
  | "resampling-window";

export type JpegDataReason =
  | "start-of-image"
  | "unexpected-marker"
  | "marker-not-found"
  | "invalid-huffman-code"
  | "huffman-table-full"
  | "quantization-table"
  | "sampling-factor"
  | "block-outside-frame"
  | "no-frame"
  | "resolution-limit"
  | "memory-limit";

export class JpegNotHandledError extends Error {
  constructor(readonly reason: JpegNotHandledReason) {
    super(`JPEG stream not handled by our decoder: ${reason}`);
    this.name = "JpegNotHandledError";
  }
}

export class JpegDataError extends Error {
  constructor(readonly reason: JpegDataReason) {
    super(`JPEG stream refused: ${reason}`);
    this.name = "JpegDataError";
  }
}
