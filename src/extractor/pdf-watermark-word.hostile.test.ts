/** A watermark must never cost a document its reading: the font programs compared with its shapes are paid out of the
 *  document's one budget (`pdf-objects/bounds.ts#MAX_DOCUMENT_BYTES`). Builds its PDF: no real file holds such fonts. */
import { deflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";

const stream = (dictionary: string, bytes: Uint8Array): string => {
  const packed = deflateSync(bytes);
  const entries = `${dictionary} /Filter /FlateDecode /Length ${packed.length}`;
  return `<< ${entries} >>\nstream\n${packed.toString("latin1")}\nendstream`;
};

/** One page: a sentence, a picture, eight grey quadrilaterals on the diagonal, and fonts of `programBytes` zeros. */
function watermarkedPdf(programs: number, programBytes: number): Uint8Array {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "", ""];
  const add = (object: string): number => objects.push(object);
  const program = stream("", new Uint8Array(programBytes));
  const fonts = Array.from({ length: programs }, (_, index) => {
    const descriptor = add(`<< /Type /FontDescriptor /FontName /F${index} /Flags 32 /FontFile2 ${add(program)} 0 R >>`);
    const font = `<< /Type /Font /Subtype /TrueType /BaseFont /F${index} /FontDescriptor ${descriptor} 0 R >>`;
    return `/F${index} ${add(font)} 0 R`;
  });
  const text = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const samples = new Uint8Array(1_080_000).map((_, index) => index % 251);
  const image = "/Type /XObject /Subtype /Image /Width 600 /Height 600 /BitsPerComponent 8 /ColorSpace /DeviceRGB";
  const picture = add(stream(image, samples));
  const shapes = Array.from({ length: 8 }, (_, index) => {
    const [x, y] = [60 + index * 40, 100 + index * 40];
    return `${x} ${y} m ${x + 50} ${y + 5} l ${x + 45} ${y + 60} l ${x + 5} ${y + 50} l h f`;
  });
  const content = [
    "BT /H 12 Tf 72 720 Td (Hello world, this is ordinary text.) Tj ET",
    "q 200 0 0 200 300 100 cm /I Do Q 0.7 g",
    ...shapes,
  ].join("\n");
  objects[3] = stream("", Buffer.from(content));
  const resources = `<< /XObject << /I ${picture} 0 R >> /Font << /H ${text} 0 R ${fonts.join(" ")} >> >>`;
  objects[2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources ${resources} >>`;
  let file = "%PDF-1.7\n";
  const offsets = objects.map((object, index) => {
    const at = file.length;
    file += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(at).padStart(10, "0")} 00000 n \n`;
  });
  const size = objects.length + 1;
  const trailer = `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF`;
  return new Uint8Array(
    Buffer.from(`${file}xref\n0 ${size}\n0000000000 65535 f \n${offsets.join("")}${trailer}`, "latin1"),
  );
}

describe("the fonts read for a watermark", () => {
  it("🔴 never use up the document's budget: the page is published, its picture too", async () => {
    // FAILS WITH (18/12/2026): PdfObjectsRefusal: pdf-objects: document-too-large
    const { pages } = await extractPdf(watermarkedPdf(4, 49_900_000));
    expect(pages[0]!.map((block) => block.kind)).toEqual(["paragraph", "image"]);
  }, 120_000);
});
