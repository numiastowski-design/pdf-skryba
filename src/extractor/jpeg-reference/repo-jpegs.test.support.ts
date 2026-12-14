/** The repository's own JPEGs: every public JPEG file and every DCT image of every public PDF (`fixtures/PUBLIC.tsv`,
 *  through `public-fixtures.test.support.ts`; page XObjects, and those of their forms to depth 3), each stream once,
 *  named by its path, `#index` for a PDF's. Shared by the tests and by the script that computed their libjpeg-turbo
 *  references. */

import { readFileSync } from "node:fs";

import { openPdfObjects } from "../pdf-objects/document";
import type { PdfDictionary } from "../pdf-objects/objects";
import { publicFixturePath, publicFixtures } from "../public-fixtures.test.support";

/** The DCT streams of a PDF's pages, forms followed to depth 3, each stream once. */
function dctStreamsOf(file: string): Uint8Array[] {
  const doc = openPdfObjects(new Uint8Array(readFileSync(file)));
  const seen = new Set<number>();
  const found: Uint8Array[] = [];
  const visit = (resources: PdfDictionary | undefined, depth: number): void => {
    const xobjects = doc.resolveDictionary(resources?.get("XObject"));
    if (xobjects === undefined || depth > 3) return;
    for (const [, value] of xobjects) {
      const stream = doc.resolve(value);
      if (stream?.kind !== "stream" || seen.has(stream.start)) continue;
      seen.add(stream.start);
      const subtype = doc.resolve(stream.dictionary.get("Subtype"));
      if (subtype?.kind === "name" && subtype.value === "Form")
        visit(doc.resolveDictionary(stream.dictionary.get("Resources")), depth + 1);
      else if (doc.readImageStream(stream).imageFilter === "DCTDecode") found.push(doc.readImageStream(stream).data);
    }
  };
  for (const page of doc.readPages()) visit(page.resources, 0);
  return found;
}

export function repositoryJpegs(): [string, Uint8Array][] {
  const jpegs: [string, Uint8Array][] = publicFixtures(".jpg", ".jpeg").map((path) => [
    path,
    new Uint8Array(readFileSync(publicFixturePath(path))),
  ]);
  // The PDFs a test used to build (`fixtures/pdf-built/`, frozen 14/12/2026) are inputs of their own test, not documents:
  // their pictures have no libjpeg-turbo reference, and some are broken on purpose (`pdf-jpeg-images.refused.test.ts`).
  for (const path of publicFixtures(".pdf").filter((pdf) => !pdf.startsWith("fixtures/pdf-built/"))) {
    let streams: Uint8Array[] = [];
    try {
      streams = dctStreamsOf(publicFixturePath(path));
    } catch {
      continue; // a document the object reader refuses (encrypted without a password): no picture to read
    }
    streams.forEach((stream, index) => jpegs.push([`${path}#${index}`, stream]));
  }
  return jpegs;
}
