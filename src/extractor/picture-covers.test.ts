/** `coveredPictures`: a picture painted, then wholly hidden by a solid opaque rectangle filled after it, is not published
 *  (decision of the owner, 18/12/2026). Specimen: 06-homes-england p1, the skyline strip under the cover's teal. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "./pdf";
import type { PdfOperator } from "./pdf-ops";
import { coveredPictures, withoutCoveredPictures } from "./picture-covers";

const save: PdfOperator = { operator: "save", operands: null };
const restore: PdfOperator = { operator: "restore", operands: null };
const colour: PdfOperator = { operator: "setFillRGBColor", operands: ["#58c5c7"] };
const picture = (x = 10, y = 10, width = 100, height = 50): PdfOperator[] => [
  save,
  { operator: "transform", operands: { a: width, b: 0, c: 0, d: height, e: x, f: y } },
  { operator: "paintImageXObject", operands: ["Im1", undefined] },
  restore,
];
const rectangle = (x = 0, y = 0, width = 600, height = 800, paint = "fill"): PdfOperator => ({
  operator: "constructPath",
  operands: {
    paint,
    subpaths: [
      [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
        { x, y },
      ],
    ],
  },
});
/** How many of the pictures of `ops` are covered. */
const countOf = (ops: PdfOperator[], isLayerVisible?: (group: unknown) => boolean): number =>
  coveredPictures(ops, isLayerVisible).size;

describe("coveredPictures (ISO 32000-2 §8.2, the painters model)", () => {
  it("names the operator of a picture wholly under a solid rectangle filled after it", () => {
    expect([...coveredPictures([...picture(), colour, rectangle()])]).toEqual([2]);
  });

  it("the same picture painted again over the rectangle is kept: each painting is judged", () => {
    expect([...coveredPictures([...picture(), colour, rectangle(), ...picture()])]).toEqual([2]);
  });

  it("keeps a picture painted after the fill, or that sticks out of it", () => {
    expect(countOf([colour, rectangle(), ...picture()])).toBe(0);
    expect(countOf([...picture(), colour, rectangle(0, 0, 100, 800)])).toBe(0);
  });

  it("a sliver past the fill is no reason to publish it (06-homes p1, 1.5 pt of 595), a twentieth is", () => {
    // FAILS WITH (18/12/2026): expected +0 to be 1 (a picture wholly inside the fill only).
    expect(countOf([...picture(0, 26, 595, 92), colour, rectangle(1.5, 0, 600, 800)])).toBe(1);
    expect(countOf([...picture(0, 26, 595, 92), colour, rectangle(30, 0, 600, 800)])).toBe(0);
  });

  it("keeps it at every doubt: a stroke, an opacity, a graphics state dictionary, an unread colour, a hidden layer", () => {
    expect(countOf([...picture(), colour, rectangle(0, 0, 600, 800, "stroke")])).toBe(0);
    const gs: PdfOperator = { operator: "setGState", operands: [[["ca", 0.5]]] };
    expect(countOf([...picture(), colour, gs, rectangle()])).toBe(0);
    expect(countOf([...picture(), { operator: "setFillColourUnknown", operands: null }, rectangle()])).toBe(0);
    const layer: PdfOperator = { operator: "beginMarkedContentProps", operands: ["OC", { id: 1 }] };
    const end: PdfOperator = { operator: "endMarkedContent", operands: null };
    expect(countOf([...picture(), colour, layer, rectangle(), end], () => false)).toBe(0);
  });

  it("keeps it when the fill is cut by a clip, or runs through letters used as a clip", () => {
    const window = rectangle(0, 0, 50, 50);
    const clip: PdfOperator = {
      operator: "constructPath",
      operands: { ...(window.operands as object), paint: undefined, clip: true },
    };
    expect(countOf([...picture(), colour, clip, rectangle()])).toBe(0);
    const letters: PdfOperator[] = [
      { operator: "setTextRenderingMode", operands: [7] },
      { operator: "showText", operands: [[]] },
    ];
    expect(countOf([...picture(), colour, ...letters, rectangle()])).toBe(0);
  });

  it("20 000 pictures under 5 000 small fills stay fast, and past the cap nothing is covered", () => {
    const many = Array.from({ length: 20_000 }, () => picture()).flat();
    const fills = Array.from({ length: 5_000 }, () => rectangle(0, 0, 1, 1));
    const start = performance.now();
    expect(countOf([...many, colour, ...fills])).toBe(0);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

/** A one-page PDF (600 x 800) holding a 4 x 4 picture `Im`, a form `Fm` in the switched-off group `Off`, and `content`. */
function pdfOf(content: string, form = "0 0 600 800 re f"): Uint8Array {
  const stream = (entries: string, body: string): string =>
    `<< ${entries} /Length ${String(body.length)} >>\nstream\n${body}\nendstream`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [7 0 R] /D << /OFF [7 0 R] >> >> >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 600 800] >>",
    "<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /XObject << /Im 5 0 R /Fm 6 0 R >> /Font << /F 8 0 R >> /Properties << /Off 7 0 R >> >> >>",
    stream("", content),
    stream(
      "/Type /XObject /Subtype /Image /Width 4 /Height 4 /ColorSpace /DeviceRGB /BitsPerComponent 8",
      Array.from({ length: 48 }, (_, index) => String.fromCharCode((index * 37 + 11) % 256)).join(""),
    ),
    stream("/Type /XObject /Subtype /Form /BBox [0 0 600 800] /OC 7 0 R", form),
    "<< /Type /OCG /Name (Off) >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let file = "%PDF-1.7\n";
  let table = `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f\r\n`;
  objects.forEach((body, index) => {
    table += `${String(file.length).padStart(10, "0")} 00000 n\r\n`;
    file += `${String(index + 1)} 0 obj\n${body}\nendobj\n`;
  });
  const trailer = `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(file.length)}\n%%EOF\n`;
  return Uint8Array.from(Buffer.from(file + table + trailer, "latin1"));
}
/** The pictures published from a page, and its words. */
async function publishedOf(pdf: Uint8Array): Promise<{ images: number; text: string }> {
  const { pages } = await extractPdf(pdf);
  let images = 0;
  walkBlocks(pages[0] ?? [], (block) => {
    if (block.kind === "image") images += 1;
  });
  return { images, text: JSON.stringify(pages[0] ?? []) };
}
const WORDS = "BT /F 20 Tf 50 600 Td (Visible words) Tj ET";
const PAINTED = "q 90 0 0 90 10 305 cm /Im Do Q 0.2 0.5 0.8 rg ";

describe("what does not hide a picture, through the whole reader (review of 18/12/2026)", () => {
  it("witness: the picture alone is published, under a plain fill it is not", async () => {
    expect((await publishedOf(pdfOf(`${PAINTED} ${WORDS}`))).images).toBe(1);
    expect((await publishedOf(pdfOf(`${PAINTED} 0 0 600 800 re f ${WORDS}`))).images).toBe(0);
  });

  it("a form that belongs to a layer covers nothing: its /OC is not read (ISO 32000-1 §8.11.3.3)", async () => {
    // FAILS WITH (18/12/2026): expected +0 to be 1
    expect((await publishedOf(pdfOf(`${PAINTED} /Fm Do ${WORDS}`))).images).toBe(1);
  });

  it("the words of such a form, and those after it, are read as before", async () => {
    const { images, text } = await publishedOf(
      pdfOf(`${PAINTED} /Fm Do ${WORDS}`, "/Span BMC 0 0 600 800 re f BT /F 20 Tf 50 100 Td (Form words) Tj ET"),
    );
    expect(images).toBe(1);
    expect(text).toContain("Visible words");
    expect(text).toContain("Form words");
  });

  it("words under a rectangle of such a form stay", async () => {
    const after = "0 g BT /F 20 Tf 50 100 Td (Later words) Tj ET";
    const textOf = async (fill: string) => (await publishedOf(pdfOf(`${WORDS} ${PAINTED} ${fill} ${after}`))).text;
    expect(await textOf("0 0 600 800 re f")).not.toContain("Visible words");
    // FAILS WITH (18/12/2026): the words are hidden, as under the plain fill.
    expect(await textOf("/Fm Do")).toContain("Visible words");
  });

  it("a picture painted in a switched-off layer is not published", async () => {
    const hidden = `/OC /Off BDC ${PAINTED} EMC ${WORDS}`;
    // FAILS WITH (18/12/2026): expected 1 to be +0
    expect((await publishedOf(pdfOf(hidden))).images).toBe(0);
  });

  it("a clip with a curved side is no rectangle: the fill under it may leave the picture in view", async () => {
    // Four straight corners, then a curve that cuts the picture's side away.
    const clip = "0 200 m 300 200 l 300 500 l 0 500 l 300 500 300 200 0 200 c W n";
    // FAILS WITH (18/12/2026): expected +0 to be 1
    expect((await publishedOf(pdfOf(`${PAINTED} q ${clip} 0 0 600 800 re f Q ${WORDS}`))).images).toBe(1);
  });
});

describe("withoutCoveredPictures", () => {
  it("keeps every operator at its place: the marks and the text are dated by it", () => {
    const ops = [...picture(), colour, rectangle(), ...picture()];
    const left = withoutCoveredPictures(ops, undefined);
    // FAILS WITH (18/12/2026): expected 9 to be 10
    expect(left.length).toBe(ops.length);
    expect(left[5]).toBe(ops[5]);
    expect(left.filter(({ operator }) => operator === "paintImageXObject")).toEqual([ops[8]]);
  });
});

describe("06-homes-england: the skyline strip under the cover", () => {
  it("p1 publishes the emblem and ONE skyline; the strip of the following pages stays", async () => {
    const file = join(
      dirname(fileURLToPath(import.meta.url)),
      "../../fixtures/docx-reel/06-homes-england-ims-registration-Word.pdf",
    );
    const { pages } = await extractPdf(new Uint8Array(readFileSync(file)));
    const count = (page: number): number => {
      let images = 0;
      walkBlocks(pages[page - 1] ?? [], (block) => {
        if (block.kind === "image") images += 1;
      });
      return images;
    };
    expect([count(1), count(2), count(3), count(4)]).toEqual([2, 1, 1, 1]);
  }, 60_000);
});
