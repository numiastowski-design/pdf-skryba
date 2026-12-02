import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";
import { openPdfObjects } from "./pdf-objects/document";
import { copyPdfPages } from "./pdf-page-copy";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/pdf");
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(join(FIXTURES, name)));

/** What a document reads to: every page's blocks, the pictures with the pages they are placed on, the notices. */
const readingOf = async (bytes: Uint8Array) => {
  const extraction = await extractPdf(bytes, "fr");
  const images = (extraction.images ?? [])
    .map((image) => `${image.sha256} ${[...(extraction.pagesOfImage?.get(image.sha256) ?? [])].join(",")}`)
    .sort();
  return { pages: extraction.pages, images, notices: extraction.notices };
};

/** What a page draws: its visible box, its rotation and its content streams decoded, end to end. */
const drawingOf = (bytes: Uint8Array, pageIndex: number) => {
  const doc = openPdfObjects(bytes);
  const page = doc.readPages()[pageIndex]!;
  const contents = doc.resolve(page.dictionary.get("Contents"));
  const streams = contents?.kind === "array" ? contents.items.map((item) => doc.resolve(item)) : [contents];
  const content = streams
    .map((stream) => (stream?.kind === "stream" ? Buffer.from(doc.readStreamBytes(stream)).toString("latin1") : ""))
    .join("\n");
  return { box: page.visibleBox, rotation: page.rotation, content };
};

describe("copyPdfPages: some pages of a PDF written as a PDF of their own", () => {
  it("all pages copied read exactly as the original document: blocks, pictures and their pages, notices", async () => {
    for (const name of [
      "05a-Rapport-Annuel-Digital.pdf",
      "30-Bulletin-Fusion-Et-Couleur.pdf",
      "05d-Dossier-Mixte.pdf",
      "21-Encadre-Avec-Intitule.pdf",
      "11-Brochure-Deux-Colonnes.pdf",
    ]) {
      const original = fixture(name);
      const all = openPdfObjects(original)
        .readPages()
        .map((_, index) => index);
      expect(await readingOf(copyPdfPages(original, all)), name).toEqual(await readingOf(original));
    }
  }, 120_000);

  it("some pages copied, in the order asked: each draws what its original page draws", () => {
    const original = fixture("05d-Dossier-Mixte.pdf");
    const copy = copyPdfPages(original, [2, 0]);
    expect(openPdfObjects(copy).readPages().length).toBe(2);
    expect(drawingOf(copy, 0)).toEqual(drawingOf(original, 2));
    expect(drawingOf(copy, 1)).toEqual(drawingOf(original, 0));
  });

  it("an encrypted PDF (RC4, empty user password) is copied decrypted: the copy has no /Encrypt and reads the same", async () => {
    const original = fixture("59-Document-Chiffre-RC4.pdf");
    expect(openPdfObjects(original).readTrailer().has("Encrypt")).toBe(true);
    const copy = copyPdfPages(original, [0]);
    expect(openPdfObjects(copy).readTrailer().has("Encrypt")).toBe(false);
    expect(await readingOf(copy)).toEqual(await readingOf(original));
  });

  it("a scanned page keeps its pictures, byte for byte", () => {
    // The bytes of every image XObject a page's resources name, as the file holds them (decrypted, still encoded).
    const picturesOf = (bytes: Uint8Array, pageIndex: number): string[] => {
      const doc = openPdfObjects(bytes);
      const xobjects = doc.resolveDictionary(doc.readPages()[pageIndex]!.resources?.get("XObject"));
      const out: string[] = [];
      for (const value of xobjects?.values() ?? []) {
        const stream = doc.resolve(value);
        if (stream?.kind === "stream") out.push(Buffer.from(doc.readRawStreamBytes(stream)).toString("base64"));
      }
      return out.sort();
    };
    const original = fixture("05b-Archive-Scannee-40p.pdf");
    const copy = copyPdfPages(original, [3]);
    expect(picturesOf(original, 3).length).toBeGreaterThan(0);
    expect(picturesOf(copy, 0)).toEqual(picturesOf(original, 3));
  });

  it("refuses a page that does not exist", () => {
    expect(() => copyPdfPages(fixture("21-Encadre-Avec-Intitule.pdf"), [99])).toThrow(RangeError);
  });
});
