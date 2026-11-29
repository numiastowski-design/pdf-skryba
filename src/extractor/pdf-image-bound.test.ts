/** One image that trips a parser bound is skipped ALONE (decision of the owner, 29/11/2026): the document is published
 *  without it and the page says it, instead of the whole document being refused for security. A bound tripped outside
 *  an image still refuses the document. The bound itself still stops the reading at once. */
import { deflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { extractPdf } from "./pdf";
import { publishedWords } from "./pdf-document-fuzz.test.support";
import { openEmbeddedImages } from "./pdf-embedded-images";
import { PdfObjectsRefusal } from "./pdf-objects/refusal";

/** A token past `MAX_TOKEN_BYTES` (64): a 200-digit number. */
const LONG_NUMBER = "1".repeat(200);

const text = (s: string): Buffer => Buffer.from(s, "latin1");

/** A 64 x 64 RGB Flate image, `extra` added to its dictionary. */
const image = (extra: string, fill: number): Buffer => {
  const data = Buffer.from(deflateSync(Buffer.alloc(64 * 64 * 3, fill)));
  return Buffer.concat([
    text(
      `<< /Type /XObject /Subtype /Image /Width 64 /Height 64 /BitsPerComponent 8 /ColorSpace /DeviceRGB /Filter /FlateDecode ${extra} /Length ${data.length} >>\nstream\n`,
    ),
    data,
    text("\nendstream"),
  ]);
};

/** A one-page PDF: a line of text, then two images, `/Im1` intact and `/Im2` given `secondExtra`; `trailing` ends the
 *  page content; object 8 is a decode-parameters dictionary holding the long number. */
function pdfWithTwoImages(secondExtra: string, trailing = ""): Uint8Array {
  const content = `BT /F1 12 Tf 72 700 Td (Hello world here) Tj ET q 100 0 0 100 72 400 cm /Im1 Do Q q 100 0 0 100 300 400 cm /Im2 Do Q ${trailing}`;
  const bodies = [
    text("<< /Type /Catalog /Pages 2 0 R >>"),
    text("<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>"),
    text(
      "<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> /XObject << /Im1 6 0 R /Im2 7 0 R >> >> >>",
    ),
    text(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`),
    text("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),
    image("", 200),
    image(secondExtra, 60),
    text(`<< /Predictor 1 /Columns ${LONG_NUMBER} >>`),
  ];
  const chunks: Buffer[] = [text("%PDF-1.4\n")];
  const offsets: number[] = [];
  let length = chunks[0]!.length;
  bodies.forEach((body, i) => {
    offsets.push(length);
    const object = Buffer.concat([text(`${i + 1} 0 obj\n`), body, text("\nendobj\n")]);
    chunks.push(object);
    length += object.length;
  });
  let table = `xref\n0 ${bodies.length + 1}\n0000000000 65535 f\r\n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, "0")} 00000 n\r\n`;
  chunks.push(text(`${table}trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`));
  return new Uint8Array(Buffer.concat(chunks));
}

/** The refusal reason a reading ends on, `undefined` when it publishes. */
async function refusalOf(bytes: Uint8Array): Promise<string | undefined> {
  try {
    await extractPdf(bytes);
    return undefined;
  } catch (error) {
    const cause = (error as { cause?: unknown }).cause;
    if (cause instanceof PdfObjectsRefusal) return cause.reason;
    if (error instanceof PdfObjectsRefusal) return error.reason;
    throw error;
  }
}

describe("one image that trips a parser bound is skipped alone (decision of 29/11/2026)", () => {
  it("the intact document publishes both images", async () => {
    const result = await extractPdf(pdfWithTwoImages(""));
    expect(result.images ?? []).toHaveLength(2);
  });

  it("an image whose decode parameters hold a 200-digit number: published without it, and the page says so", async () => {
    const intact = await extractPdf(pdfWithTwoImages(""));
    const result = await extractPdf(pdfWithTwoImages("/DecodeParms 8 0 R"));
    expect(result.images ?? []).toHaveLength(1);
    // The image left is the intact one, unchanged, and so are the words.
    expect(intact.images).toContainEqual(result.images![0]);
    expect(publishedWords(result.pages)).toEqual(publishedWords(intact.pages));
    expect(publishedWords(result.pages)).toContain("Hello");
    expect(result.notices).toContainEqual(expect.objectContaining({ kind: "pdf-image-unread", unreadable: 1 }));
    expect(intact.notices ?? []).not.toContainEqual(expect.objectContaining({ kind: "pdf-image-unread" }));
  });

  it("the reader of the published bytes skips that image the same way, and still reads the other", async () => {
    const read = await openEmbeddedImages(pdfWithTwoImages("/DecodeParms 8 0 R"));
    expect(read("6R")).toBeDefined();
    expect(read("7R")).toBeUndefined();
  });

  it("a 200-digit token in the page content, outside any image: the document is still refused", async () => {
    expect(await refusalOf(pdfWithTwoImages("", `${LONG_NUMBER} w`))).toBe("token-too-long");
  });
});

describe("what the decision of 29/11/2026 does NOT reach yet, pinned as it is", () => {
  // The bound trips while the XObject's own object is parsed, BEFORE its `/Subtype` is known: it may be a form carrying
  // text (the decision of 24/11/2026 never calls such an object a lost picture). Left refusing until the owner says
  // which way an XObject of unknown kind goes.
  it("an XObject whose own dictionary holds a 200-digit number: the document is still refused", async () => {
    expect(await refusalOf(pdfWithTwoImages(`/Foo ${LONG_NUMBER}`))).toBe("token-too-long");
  });

  // An inline image is never published nor counted (`BI` maps to no operator), and skipping a header that did not
  // parse means finding its `EI` by scanning binary data, where a stray ` EI ` would turn pixels into words.
  it("an inline image whose header holds a 200-digit number: the document is still refused", async () => {
    expect(await refusalOf(pdfWithTwoImages("", `BI /W 1 /H 1 /BPC 8 /CS /G /Foo ${LONG_NUMBER} ID x EI`))).toBe(
      "token-too-long",
    );
  });
});
