/** Which decoder gives the raw components of a JPEG: the vendored jpeg-js decoder (`vendor/jpeg-js-decoder.cjs`), or
 *  our own (`jpeg/decode-baseline.ts`), which replaces it piece by piece, each piece kept only if its output is
 *  byte-identical.
 *  Decides: the switch (OFF by default, until the parity proof is accepted), and the hand-over: with the switch on, our
 *  decoder answers; what it refuses by its own errors (a progressive frame, an arithmetic-coded one, a malformed
 *  stream) goes to the vendored decoder, which decodes it or refuses it itself. Any other error is a fault of ours and
 *  is not hidden behind the vendored decoder.
 *  NOT here: what the caller does with the components (`pdf-image-pixels.ts`). */

import { decodeBaselineJpeg, type BaselineDecodeOptions, type RawComponents } from "./jpeg/decode-baseline";
import { JpegDataError, JpegNotHandledError } from "./jpeg/errors";
import { decodeRaw } from "./vendor/jpeg-js-decoder.cjs";

let ownDecoderEnabled = false;

/** Turns our decoder on or off for every later decode. */
export function setOwnJpegDecoder(enabled: boolean): void {
  ownDecoderEnabled = enabled;
}

export function isOwnJpegDecoderEnabled(): boolean {
  return ownDecoderEnabled;
}

/** The raw components of a JPEG, by the decoder the switch chooses. */
export function decodeJpegComponents(data: Uint8Array, options: BaselineDecodeOptions): RawComponents {
  if (ownDecoderEnabled) {
    try {
      return decodeBaselineJpeg(data, options);
    } catch (error) {
      if (!(error instanceof JpegNotHandledError) && !(error instanceof JpegDataError)) throw error;
    }
  }
  return decodeRaw(data, options);
}
