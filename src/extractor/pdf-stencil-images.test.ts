/** A stencil mask coded with CCITTFaxDecode (L'Alouette `sd-2479793` p1 and p4, 13/12/2026: the lark and a drawing left
 *  unread, cause `mask`). The picture of `fixtures/pdf/60-Image-CCITT-Groupe4.pdf` (24 × 20, 147 black pixels drawn by
 *  its generator) is read here AS a stencil mask: its black samples (0) are where it paints (`/Decode [0 1]`). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { openPdfObjects } from "./pdf-objects/document";
import type { PdfValue } from "./pdf-objects/objects";
import { decodeStencilImageObject } from "./pdf-stencil-images";

const RGBA = 4;
const FILE = new Uint8Array(readFileSync(join(__dirname, "../../fixtures/pdf/60-Image-CCITT-Groupe4.pdf")));

describe("decodeStencilImageObject: a CCITT stencil mask", () => {
  it("🔴 paints the fill colour on its 147 black samples, transparent elsewhere", () => {
    // FAILS WITH: undefined — a CCITT stencil mask was refused (`isStencilSupported`: Flate or uncoded only).
    const doc = openPdfObjects(FILE);
    const page = doc.readPages()[0]!;
    const stream = doc.resolve(doc.resolveDictionary(page.resources?.get("XObject"))?.get("Im1"));
    if (stream?.kind !== "stream") throw new Error("the fixture's picture is missing");
    const dictionary = stream.dictionary as Map<string, PdfValue>;
    dictionary.set("ImageMask", { kind: "bool", value: true });
    dictionary.delete("ColorSpace");
    const image = decodeStencilImageObject(doc, page, "Im1", { rgba: RGBA }, "#cc2200");
    expect(image).toBeDefined();
    expect([image!.width, image!.height, image!.kind]).toEqual([24, 20, RGBA]);
    let painted = 0;
    for (let pixel = 0; pixel < 24 * 20; pixel += 1)
      if (image!.data[pixel * 4 + 3] === 255) {
        painted += 1;
        expect([image!.data[pixel * 4], image!.data[pixel * 4 + 1], image!.data[pixel * 4 + 2]]).toEqual([
          0xcc, 0x22, 0,
        ]);
      }
    expect(painted).toBe(147);
  });
});
