/** Which decoder gives the raw components of a JPEG, and how a JPEG is rendered: the vendored jpeg-js decoder
 *  (`vendor/jpeg-js-decoder.cjs`), or our own (`jpeg/decode-baseline.ts`), which replaces it piece by piece, each piece
 *  kept only if its output is byte-identical.
 *  Decides:
 *  - the switch (ON by default since 01/12/2026, the owner's « ok » after the parity proof: 259 of 260 corpus JPEGs
 *    byte-identical to the vendored decoder, the 260th a cut stream both refuse), and the hand-over: with it on, our
 *    decoder answers; what it refuses by its own errors (an arithmetic-coded frame, a malformed stream) goes to the
 *    vendored decoder, which decodes it or refuses it itself. Any other error is a fault of ours and is not hidden
 *    behind the vendored decoder;
 *  - the rendering options, all three ON by default since 01/12/2026 (with them our output is byte-identical to
 *    libjpeg-turbo's on the 259 decodable corpus JPEGs; `setJpegRendering({})` renders as the vendored decoder), each
 *    bringing the output to libjpeg's: `idct: "islow"` and `upsampling: "fancy"` (our decoder only, so they apply when
 *    the switch is on), `colour: "libjpeg"` (the reader's colour conversion, whichever decoder answers).
 *  NOT here: what the caller does with the components (`pdf-image-pixels.ts`), the conversions (`jpeg-colour.ts`). */

import type { JpegColourConversion } from "../jpeg-colour";
import { decodeBaselineJpeg, type BaselineDecodeOptions, type RawComponents } from "./jpeg/decode-baseline";
import { JpegDataError, JpegNotHandledError } from "./jpeg/errors";
import type { RenderingOptions } from "./jpeg/picture-output";
import { decodeRaw } from "./vendor/jpeg-js-decoder.cjs";

export interface JpegRendering extends RenderingOptions {
  readonly colour?: JpegColourConversion;
}

/** The default rendering: libjpeg's, byte for byte (each option closer to libjpeg on every corpus file, farther on none). */
const LIBJPEG_RENDERING: JpegRendering = { idct: "islow", upsampling: "fancy", colour: "libjpeg" };

let ownDecoderEnabled = true;
let rendering: JpegRendering = LIBJPEG_RENDERING;

/** Turns our decoder on or off for every later decode. */
export function setOwnJpegDecoder(enabled: boolean): void {
  ownDecoderEnabled = enabled;
}

export function isOwnJpegDecoderEnabled(): boolean {
  return ownDecoderEnabled;
}

/** Sets the rendering options for every later decode (`{}`: the vendored decoder's rendering). */
export function setJpegRendering(options: JpegRendering): void {
  rendering = { ...options };
}

export function jpegRendering(): JpegRendering {
  return rendering;
}

/** The colour conversion the rendering options choose. */
export function jpegColourConversion(): JpegColourConversion {
  return rendering.colour ?? "reference";
}

/** The raw components of a JPEG, by the decoder the switch chooses. */
export function decodeJpegComponents(data: Uint8Array, options: BaselineDecodeOptions): RawComponents {
  if (ownDecoderEnabled) {
    try {
      const { idct, upsampling } = rendering;
      return decodeBaselineJpeg(data, {
        ...options,
        ...(idct === undefined ? {} : { idct }),
        ...(upsampling === undefined ? {} : { upsampling }),
      });
    } catch (error) {
      if (!(error instanceof JpegNotHandledError) && !(error instanceof JpegDataError)) throw error;
    }
  }
  return decodeRaw(data, options);
}
