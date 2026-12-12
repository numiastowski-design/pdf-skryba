import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";
import { openPdfObjects } from "./pdf-objects/document";
import { copyPdfPages, openPdfPageCopier } from "./pdf-page-copy";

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

  it("withoutPictures: every image is an empty mask that paints nothing, the text and the drawing stay", async () => {
    // What a reader of the page sees once its pictures are gone: the text a picture holds (a screenshot, a logo) is no
    // longer on the page, and nothing is painted over the rest.
    const imagesOf = (bytes: Uint8Array, pageIndex: number): string[] => {
      const doc = openPdfObjects(bytes);
      const xobjects = doc.resolveDictionary(doc.readPages()[pageIndex]!.resources?.get("XObject"));
      const out: string[] = [];
      for (const value of xobjects?.values() ?? []) {
        const stream = doc.resolve(value);
        const subtype = stream?.kind === "stream" ? stream.dictionary.get("Subtype") : undefined;
        if (stream?.kind !== "stream" || subtype?.kind !== "name" || subtype.value !== "Image") continue;
        const mask = stream.dictionary.get("ImageMask");
        out.push(
          `${mask?.kind === "bool" && mask.value} ${Buffer.from(doc.readRawStreamBytes(stream)).toString("hex")}`,
        );
      }
      return out;
    };
    const original = fixture("05b-Archive-Scannee-40p.pdf");
    const copy = copyPdfPages(original, [3], { withoutPictures: true });
    expect(imagesOf(original, 3).length).toBeGreaterThan(0);
    expect(imagesOf(copy, 0)).toEqual(imagesOf(original, 3).map(() => "true 80"));
    expect(drawingOf(copy, 0)).toEqual(drawingOf(original, 3));
    const text = fixture("20-Sommaire-Puis-Section.pdf");
    expect((await readingOf(copyPdfPages(text, [0, 1], { withoutPictures: true }))).pages).toEqual(
      (await readingOf(text)).pages,
    );
  });

  it("refuses a page that does not exist", () => {
    expect(() => copyPdfPages(fixture("21-Encadre-Avec-Intitule.pdf"), [99])).toThrow(RangeError);
  });

  // 03/12/2026 (review): each missing reference became an object of its own, so a hostile file naming millions of them
  // ran the copy out of memory. §7.3.10: a reference to an object the file does not have is null, and is written so.
  it("references to objects the file does not have are written null in place: no object is made for them", () => {
    const copy = new TextDecoder("latin1").decode(copyPdfPages(manyReferences(1_000, { present: false }), [0]));
    expect(copy).toContain(`/X [${Array.from({ length: 1_000 }, () => "null").join(" ")}]`);
    expect(copy).toContain("/Size 4 ");
  });

  // 03/12/2026: the queue of objects to copy was emptied with `Array.shift`, quadratic in the objects met (200 000
  // references: 53 s). Each object is now taken once, by index. Judged by GROWTH, never by a clock: four times the
  // objects take about four times the time; quadratic work would take sixteen. The wide gap keeps the verdict clear of
  // the noise of a loaded machine (a ratio of 3.6 was seen for 2× under the parallel suite, 03/12/2026).
  // INTERLEAVED (11/12/2026): the three small runs then the three large ones fell in different moments of the parallel
  // suite, and a run of 436 ms is likelier to be interrupted than one of 100 ms; the ratio went past 8 twice (09/12,
  // 10/12) while it reads 4.36 alone. Small and large now alternate, five of each, so both see the same load; the
  // fastest of each is kept. Quadratic work still reads about 16: noise only adds time, the fastest run is the truest.
  it("four times the objects to copy take about four times the time, never sixteen", () => {
    const timeOf = (bytes: Uint8Array): number => {
      const started = performance.now();
      copyPdfPages(bytes, [0]);
      return performance.now() - started;
    };
    const smallBytes = manyReferences(25_000, { present: true });
    const largeBytes = manyReferences(100_000, { present: true });
    timeOf(manyReferences(10_000, { present: true }));
    let small = Number.POSITIVE_INFINITY;
    let large = Number.POSITIVE_INFINITY;
    for (let round = 0; round < 5; round += 1) {
      small = Math.min(small, timeOf(smallBytes));
      large = Math.min(large, timeOf(largeBytes));
    }
    expect(large / small).toBeLessThan(8);
  }, 60_000);
});

describe("copyPdfPages: one object copied once, whatever generation numbers name it", () => {
  // Counter-review of 03/12/2026: references were numbered by object AND generation, while the reader resolves by object
  // only; `7 0 R` … `7 9999 R` copied object 7 ten thousand times (a hostile file of 600 KB ran the copy out of memory).
  it("ten thousand references to one object under as many generation numbers: the object is written once", () => {
    const copy = new TextDecoder("latin1").decode(copyPdfPages(sameObjectManyGenerations(10_000), [0]));
    expect(copy.match(/ 0 obj\n/g)).toHaveLength(4);
    expect(copy.match(/\/Big <(?:78)+>/g)).toHaveLength(1);
  });
});

describe("openPdfPageCopier: one file opened once, the size of a copy known without writing it", () => {
  it("sizeOf gives the exact length of the copy of an unencrypted file, for any pages asked", () => {
    for (const [name, pages] of [
      ["05d-Dossier-Mixte.pdf", [2, 0]],
      ["05b-Archive-Scannee-40p.pdf", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]],
      ["05b-Archive-Scannee-40p.pdf", [39]],
      ["30-Bulletin-Fusion-Et-Couleur.pdf", [0]],
    ] as const) {
      const bytes = fixture(name);
      const copier = openPdfPageCopier(bytes);
      expect(copier.sizeOf(pages), name).toBe(copyPdfPages(bytes, pages).length);
      expect(copier.copy(pages), name).toEqual(copyPdfPages(bytes, pages));
    }
  });

  // Counter-review of 03/12/2026: measuring counted a stream's declared length and charged nothing, so a batch could pass
  // the measure and be refused only when copied. sizeOf now does the copy's work (same reads, same budget), unjoined.
  it("on an encrypted file too, sizeOf is the exact length of the copy", () => {
    const bytes = fixture("59-Document-Chiffre-RC4.pdf");
    expect(openPdfPageCopier(bytes).sizeOf([0])).toBe(copyPdfPages(bytes, [0]).length);
  });

  it("sizeOf refuses a page that does not exist, as the copy does", () => {
    expect(() => openPdfPageCopier(fixture("21-Encadre-Avec-Intitule.pdf")).sizeOf([99])).toThrow(RangeError);
  });
});

/** A one-page PDF whose resources hold an array of `count` references, to objects the file has (each `null`) or not. */
function manyReferences(count: number, { present }: { present: boolean }): Uint8Array {
  const references = Array.from({ length: count }, (_, index) => `${index + 4} 0 R`).join(" ");
  const objects = [
    "<</Type /Catalog /Pages 2 0 R>>",
    "<</Type /Pages /Kids [3 0 R] /Count 1>>",
    `<</Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] /Resources <</X [${references}]>>>>`,
    ...(present ? Array.from({ length: count }, () => "null") : []),
  ];
  let text = "%PDF-1.7\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(text.length);
    text += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = text.length;
  const rows = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  const size = objects.length + 1;
  text += `xref\n0 ${size}\n0000000000 65535 f \n${rows}trailer\n<</Size ${size} /Root 1 0 R>>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return new TextEncoder().encode(text);
}

/** A one-page PDF whose resources hold `count` references to ONE object (4, a dictionary with a long string), each under
 *  a different generation number (`4 0 R`, `4 1 R` …). */
function sameObjectManyGenerations(count: number): Uint8Array {
  const references = Array.from({ length: count }, (_, index) => `4 ${index} R`).join(" ");
  const objects = [
    "<</Type /Catalog /Pages 2 0 R>>",
    "<</Type /Pages /Kids [3 0 R] /Count 1>>",
    `<</Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] /Resources <</X [${references}]>>>>`,
    `<</Big (${"x".repeat(2_000)})>>`,
  ];
  let text = "%PDF-1.7\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(text.length);
    text += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = text.length;
  const rows = offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  const size = objects.length + 1;
  text += `xref\n0 ${size}\n0000000000 65535 f \n${rows}trailer\n<</Size ${size} /Root 1 0 R>>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return new TextEncoder().encode(text);
}
