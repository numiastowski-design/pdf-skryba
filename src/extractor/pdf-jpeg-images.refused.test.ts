/** A JPEG our decoder does not decode is refused by our own error, and the page counts the picture unreadable
 *  (`pdf-image-refusal.ts`). No other decoder stands behind ours, and no text of anyone else's reaches the count.
 *  - A FORMAT our decoder does not read — an arithmetic-coded frame (SOF9, T.81 Annex D), a 12-bit one — is read from
 *    the frame header (`codecs/jpeg/format.ts`): cause `codec`, and the JPEG is not published as it is either, since
 *    a viewer may not display it.
 *  - A malformed stream of a format we read is found only by decoding: cause `bytes`. */
import { describe, expect, it } from "vitest";

import { decodeBaselineJpeg } from "./codecs/jpeg/decode-baseline";
import { JpegNotHandledError } from "./codecs/jpeg/errors";
import { buildJpeg, flatQuantTable, seededCoefficients } from "./codecs/jpeg/jpeg-builder.test.support";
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
/** The same picture declared with 12-bit samples. */
const TWELVE_BIT_JPEG = buildJpeg({ ...GREY, precision: 12 });
/** A baseline JPEG cut inside its scan: a format we read, a stream we cannot. */
const BASELINE = buildJpeg(GREY);
const CUT_JPEG = BASELINE.subarray(0, BASELINE.length - 20);

/** A one-page PDF painting `jpeg` as the DeviceGray image `Im1`, below a paragraph (a page without text is not read
 *  as a digital page). With `inverted`, a `/Decode [1 0]` keeps the JPEG from being copied byte for byte
 *  (`pdf-embedded-images.ts` abstains on a `/Decode`), so the picture goes to the decoder. */
async function pdfPainting(jpeg: Uint8Array, inverted: boolean): Promise<Uint8Array> {
  const lib = await import("@cantoo/pdf-lib");
  const { PDFDocument, PDFName, StandardFonts, drawObject, popGraphicsState, pushGraphicsState } = lib;
  const pdf = await PDFDocument.create();
  const ref = pdf.context.register(
    pdf.context.stream(jpeg, {
      Type: "XObject",
      Subtype: "Image",
      Width: 16,
      Height: 16,
      ColorSpace: "DeviceGray",
      BitsPerComponent: 8,
      ...(inverted ? { Decode: [1, 0] } : {}),
      Filter: "DCTDecode",
    }),
  );
  const page = pdf.addPage([300, 300]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText("A paragraph above the picture, long enough to be read as a paragraph.", {
    x: 20,
    y: 260,
    size: 11,
    font,
  });
  page.node.normalizedEntries().XObject.set(PDFName.of("Im1"), ref);
  page.pushOperators(
    pushGraphicsState(),
    lib.concatTransformationMatrix(100, 0, 0, 100, 50, 50),
    drawObject("Im1"),
    popGraphicsState(),
  );
  return pdf.save();
}

describe("a JPEG our decoder refuses", () => {
  it("is refused by our own error", () => {
    expect(() => decodeBaselineJpeg(ARITHMETIC_JPEG)).toThrow(new JpegNotHandledError("frame-type"));
  });

  it.each([
    ["an arithmetic-coded frame, decoded (it has a /Decode): cause `codec`", ARITHMETIC_JPEG, true, "codec"],
    ["🔴 an arithmetic-coded frame: NOT published as it is, cause `codec`", ARITHMETIC_JPEG, false, "codec"],
    ["🔴 a 12-bit frame: NOT published as it is, cause `codec`", TWELVE_BIT_JPEG, false, "codec"],
    ["a stream cut inside its scan, decoded (it has a /Decode): cause `bytes`", CUT_JPEG, true, "bytes"],
  ] as const)("%s", async (_, jpeg, inverted, why) => {
    const result = await extractPdf(await pdfPainting(jpeg, inverted));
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
