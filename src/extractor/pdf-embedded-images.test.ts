import { describe, expect, it } from "vitest";
import { builtPdf } from "./built-pdf.test.support";
import { openEmbeddedImages, unfilterPngRows } from "./pdf-embedded-images";
import { openPdfObjects } from "./pdf-objects/document";
import { encryptedPdf } from "./pdf-password-protected.test.support";

/** Built with a PDF writer, then frozen (14/12/2026). */
const readerOf = (name: string) => openEmbeddedImages(builtPdf("pdf-embedded-images", name));

describe("openEmbeddedImages", () => {
  it("un prédicteur PNG (DecodeParms Predictor 15) est défait", async () => {
    // Object 4: a 2x1 RGB FlateDecode image, Sub filter, data [1, 10, 20, 30, 5, 5, 5], DecodeParms Predictor 15,
    // Colors 3, BitsPerComponent 8, Columns 2.
    expect((await readerOf("rgb 2x1 png predictor"))("4R")?.mimeType).toBe("image/png");
  });

  it("ÉCHOUE FERMÉ : ref inconnu, palette indexée, masque d'image", async () => {
    // Object 4: a 2x1 image in [/Indexed /DeviceRGB 1 []]; object 5: an 8x1 ImageMask of 1 bit.
    const read = await readerOf("indexed image and image mask");
    expect(read("99999R")).toBeUndefined();
    expect(read("4R")).toBeUndefined();
    expect(read("5R")).toBeUndefined();
  });
});

describe("unfilterPngRows", () => {
  it("défait les cinq filtres PNG", () => {
    // Largeur 1, 1 canal, 5 lignes : valeurs 10..14, filtres 0 à 4.
    // Up : 1 + 11 = 12 ; Average : 7 + floor((0 + 12) / 2) = 13 ; Paeth (a=0, b=13, c=0 → 13) : 1 + 13 = 14.
    const data = Uint8Array.from([0, 10, 1, 11, 2, 1, 3, 7, 4, 1]);
    expect([...unfilterPngRows(data, 1, 5, 1)!]).toEqual([10, 11, 12, 13, 14]);
  });

  it("refuse un type de filtre inconnu", () => {
    expect(unfilterPngRows(Uint8Array.from([9, 1]), 1, 1, 1)).toBeUndefined();
  });
});

/** 🔴 A REGRESSION LIVED THROUGH, 15/09 → 17/09/2026, found on a real document.
 *
 *  This module opens the PDF with `ignoreEncryption: true`. That flag tells `pdf-lib` "do not refuse to open an
 *  encrypted document" — it does NOT say "decrypt it", and `pdf-lib` does not decrypt. On an encrypted PDF, the
 *  `/DCTDecode` stream handed back as it stands is therefore CIPHERTEXT, which we labelled `image/jpeg`.
 *
 *  In production: the four encrypted documents of one connection failed, the service the image was sent to answering "Unable to
 *  process input image" on bytes that had never been an image. No test could catch it: the corpus held no encrypted
 *  PDF. The witness here is the made-up one (`fixtures/pdf/59-Document-Chiffre-RC4.pdf`); the real ones are held by
 *  the application's tests.
 *
 *  The guard is general on purpose and does not speak of encryption: bytes whose DECLARED TYPE does not match their
 *  content are never delivered. The comment of 15/09 said "identical to the original" — nobody had checked that the
 *  stream WAS a JPEG, it was assumed. */
describe("un flux qui n'est pas ce qu'il prétend", () => {
  it("🔴 sur un PDF chiffré, aucune image n'est rendue avec un type qui ment", async () => {
    const read = await openEmbeddedImages(encryptedPdf());
    // Every object of the file, read by our own object reader: its dictionaries are not encrypted, only its strings and streams.
    const document = openPdfObjects(encryptedPdf());
    const size = document.readTrailer().get("Size");
    const count = size?.kind === "number" ? size.value : 0;

    let vus = 0;
    for (let objectNumber = 1; objectNumber < count; objectNumber++) {
      const obj = document.resolve({ kind: "ref", objectNumber, generationNumber: 0 });
      if (obj?.kind !== "stream") continue;
      const subtype = obj.dictionary.get("Subtype");
      if (subtype?.kind !== "name" || subtype.value !== "Image") continue;
      vus++;
      const image = read(`${objectNumber}R`);
      if (image === undefined) continue; // abstention : le comportement voulu
      const tete = Buffer.from(image.bytes.slice(0, 4)).toString("hex");
      if (image.mimeType === "image/jpeg") expect(tete.startsWith("ffd8ff"), `objet ${objectNumber}`).toBe(true);
      if (image.mimeType === "image/png") expect(tete).toBe("89504e47");
    }
    expect(vus, "aucune image trouvée dans le PDF chiffré — le test ne prouverait rien").toBeGreaterThan(0);
  });
});
