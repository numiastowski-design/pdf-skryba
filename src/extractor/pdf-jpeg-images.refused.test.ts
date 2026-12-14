/** A JPEG our decoder does not decode is refused by our own error, and the page counts the picture unreadable
 *  (`pdf-image-refusal.ts`). No other decoder stands behind ours, and no text of anyone else's reaches the count.
 *  - A FORMAT our decoder does not read — an arithmetic-coded frame (SOF9, T.81 Annex D), a 12-bit one — is read from
 *    the frame header (`jpeg-skryba`'s `findJpegFormatRefusal`): cause `codec`, and the JPEG is not published as it is
 *    either, since a viewer may not display it.
 *  - A malformed stream of a format we read is found only by decoding: cause `bytes`. */
import { decodeJpeg, JpegNotHandledError } from "jpeg-skryba";
import { describe, expect, it } from "vitest";

import { builtPdf } from "./built-pdf.test.support";
import { buildJpeg, flatQuantTable, seededCoefficients } from "./jpeg-reference/jpeg-builder.test.support";
import { extractPdf } from "./pdf";

const GREY = {
  width: 16,
  height: 16,
  components: [{ id: 1, h: 1, v: 1, tq: 0 }],
  quantTables: new Map([[0, flatQuantTable(2)]]),
  coefficient: seededCoefficients(3),
};
/** A 16 x 16 grey JPEG whose frame marker says arithmetic coding (SOF9). */
const ARITHMETIC_JPEG = buildJpeg({ ...GREY, frameMarker: 0xc9 });
/** One-page PDFs painting a 16 x 16 DeviceGray JPEG (`buildJpeg`, the GREY picture above) as the image `Im1`, below a
 *  paragraph (a page without text is not read as a digital page), built with a PDF writer then frozen (14/12/2026). The
 *  JPEG is the arithmetic-coded one, the same declared with 12-bit samples, or a baseline one cut 20 bytes before its end
 *  (a format we read, a stream we cannot). « inverted »: a `/Decode [1 0]` keeps the JPEG from being copied byte for
 *  byte (`pdf-embedded-images.ts` abstains on a `/Decode`), so the picture goes to the decoder. */
const pdfPainting = (name: string): Uint8Array => builtPdf("pdf-jpeg-images.refused", name);

describe("a JPEG our decoder refuses", () => {
  it("is refused by our own error", () => {
    expect(() => decodeJpeg(ARITHMETIC_JPEG)).toThrow(new JpegNotHandledError("frame-type"));
  });

  it.each([
    ["an arithmetic-coded frame, decoded (it has a /Decode): cause `codec`", "arithmetic, inverted", "codec"],
    ["🔴 an arithmetic-coded frame: NOT published as it is, cause `codec`", "arithmetic", "codec"],
    ["🔴 a 12-bit frame: NOT published as it is, cause `codec`", "12-bit", "codec"],
    ["a stream cut inside its scan, decoded (it has a /Decode): cause `bytes`", "cut in its scan, inverted", "bytes"],
  ] as const)("%s", async (_, name, why) => {
    const result = await extractPdf(pdfPainting(name));
    expect(result.images ?? []).toEqual([]);
    expect(result.notices).toContainEqual(
      expect.objectContaining({
        kind: "pdf-image-unread",
        slow: 0,
        unreadable: 1,
        places: [expect.objectContaining({ page: 1, why })],
      }),
    );
  });
});
