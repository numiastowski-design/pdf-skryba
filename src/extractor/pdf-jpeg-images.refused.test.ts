/** A JPEG our decoder does not decode — here an arithmetic-coded frame (SOF9, T.81 Annex D) — is refused by our own
 *  error, and the page counts the picture unreadable, its cause read from the dictionary (`pdf-image-refusal.ts`): every
 *  declaration is one we read, so the cause is `bytes`. No other decoder stands behind ours, and no text of
 *  anyone else's reaches the count. */
import { describe, expect, it } from "vitest";

import { decodeBaselineJpeg } from "./codecs/jpeg/decode-baseline";
import { JpegNotHandledError } from "./codecs/jpeg/errors";
import { buildJpeg, flatQuantTable, seededCoefficients } from "./codecs/jpeg/jpeg-builder.test.support";
import { extractPdf } from "./pdf";

/** A 16 x 16 grey JPEG whose frame marker says arithmetic coding (SOF9). */
const ARITHMETIC_JPEG = buildJpeg({
  width: 16,
  height: 16,
  components: [{ id: 1, h: 1, v: 1, tq: 0 }],
  quantTables: new Map([[0, flatQuantTable(2)]]),
  coefficient: seededCoefficients(3),
  frameMarker: 0xc9,
});

/** A one-page PDF painting `jpeg` as the DeviceGray image `Im1`, below a paragraph (a page without text is not read
 *  as a digital page). Its `/Decode [1 0]` keeps the JPEG from being copied byte for byte (`pdf-embedded-images.ts`
 *  abstains on a `/Decode`), so the picture is decoded: without it the copy publishes the stream undecoded, and the
 *  decoder is never asked. */
async function pdfPainting(jpeg: Uint8Array): Promise<Uint8Array> {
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
      Decode: [1, 0],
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

  it("🔴 is counted unreadable by the page, cause `bytes`", async () => {
    const result = await extractPdf(await pdfPainting(ARITHMETIC_JPEG));
    expect(result.images ?? []).toEqual([]);
    expect(result.notices).toContainEqual(
      expect.objectContaining({
        kind: "pdf-image-unread",
        slow: 0,
        unreadable: 1,
        places: [expect.objectContaining({ page: 1, why: "bytes" })],
      }),
    );
  });
});
