/** The operator stream read from our document (`pdf-ops-ours.ts`). The expected names and arguments are the ones pdf.js's
 *  operator list gave for the same content (before its removal): `q`→save, `cm`→transform, `Tf`→setFont with OUR font key, a form inlined
 *  between its begin and end, a group operand as `buildLayerConfig` reads it. */
import { describe, expect, it } from "vitest";

import { readPageOperators } from "./pdf-ops-ours";
import { openPdfObjects } from "./pdf-objects/document";

/** A PDF with one page, its content, a font, an optional-content group and a form that has its own font. */
function pdfWithForm(): Uint8Array {
  const stream = (body: string, extra = ""): string =>
    `<< /Length ${body.length}${extra} >>\nstream\n${body}\nendstream`;
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>",
    "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> /Properties << /L1 6 0 R >> /XObject << /Fm0 7 0 R >> >> /Contents 4 0 R >>",
    stream("q 1 0 0 1 5 5 cm BT /F1 12 Tf 10 20 Td (Hi) Tj ET Q 0 0 10 10 re f /OC /L1 BDC EMC /Fm0 Do"),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /OCG /Name (A) >>",
    stream(
      "BT /F2 9 Tf (x) Tj ET",
      " /Type /XObject /Subtype /Form /BBox [0 0 100 100] /Resources << /Font << /F2 5 0 R >> >>",
    ),
  ];
  let file = "%PDF-1.7\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = file.length;
  let table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f\r\n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, "0")} 00000 n\r\n`;
  return Uint8Array.from(
    Buffer.from(
      `${file}${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`,
      "latin1",
    ),
  );
}

describe("ourOpsOfPage: the page's operator stream, read from our document", () => {
  const doc = openPdfObjects(pdfWithForm());
  const ops = readPageOperators(doc, doc.readPages()[0]!);
  const names = ops.map((o) => o.operator);

  it("gives the operators pdf.js gave, in order, form included", () => {
    expect(names).toEqual([
      "save",
      "transform",
      "beginText",
      "setFont",
      "moveText",
      "showText",
      "endText",
      "restore",
      "constructPath",
      "beginMarkedContentProps",
      "endMarkedContent",
      "paintFormXObjectBegin",
      "beginText",
      "setFont",
      "showText",
      "endText",
      "paintFormXObjectEnd",
    ]);
  });

  it("names each font by OUR key: the page with its empty scope, the form with its own", () => {
    const fonts = ops.filter((o) => o.operator === "setFont").map((o) => (o.operands as unknown[])[0]);
    expect(fonts).toEqual(["\u0000F1", "form:Fm0\u0000F2"]);
  });

  it("gives the cm matrix and the font size", () => {
    expect(ops[1]!.operands).toEqual({ a: 1, b: 0, c: 0, d: 1, e: 5, f: 5 });
    expect((ops[3]!.operands as unknown[])[1]).toBe(12);
  });

  it("reads the group of an /OC by its reference, as pdf.js returned it", () => {
    expect(ops[9]!.operands).toEqual(["OC", { type: "OCG", id: "6R" }]);
  });

  it("gives a form's /BBox after its /Matrix: what the form draws outside it is clipped (ISO 32000-1 §8.10.1)", () => {
    expect(ops[11]!.operands).toEqual([
      [1, 0, 0, 1, 0, 0],
      [0, 0, 100, 100],
    ]);
  });
});

/** A one-page PDF whose content is `content`, with Helvetica as /F1, and `resources` added to the page's. */
function pdfWithContent(content: string, resources = ""): Uint8Array {
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>",
    `<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >>${resources} >> /Contents 5 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let file = "%PDF-1.7\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = file.length;
  let table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f\r\n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, "0")} 00000 n\r\n`;
  return Uint8Array.from(
    Buffer.from(
      `${file}${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`,
      "latin1",
    ),
  );
}

describe("ourOpsOfPage: the show arguments carry our glyphs", () => {
  it("TJ: the glyphs of each string, and the kerning between them, in order", () => {
    const doc = openPdfObjects(pdfWithContent("BT /F1 12 Tf [(A) -100 (B)] TJ ET"));
    const shown = readPageOperators(doc, doc.readPages()[0]!).find((o) => o.operator === "showSpacedText")!;
    const items = (shown.operands as unknown[][])[0]!;
    expect(items).toHaveLength(3);
    expect((items[0] as { unicode: string }).unicode).toBe("A");
    expect(items[1]).toBe(-100);
    expect((items[2] as { unicode: string }).unicode).toBe("B");
  });

  it("': a line end, then the show", () => {
    const doc = openPdfObjects(pdfWithContent("BT /F1 12 Tf 14 TL (C) ' ET"));
    expect(readPageOperators(doc, doc.readPages()[0]!).map((o) => o.operator)).toEqual([
      "beginText",
      "setFont",
      "setLeading",
      "nextLine",
      "showText",
      "endText",
    ]);
  });

  it("sh: the shading is stated (paintShading), it hosts the white text laid after it", () => {
    const doc = openPdfObjects(pdfWithContent("/Sh1 sh BT /F1 12 Tf (E) Tj ET"));
    expect(readPageOperators(doc, doc.readPages()[0]!).map((o) => o.operator)).toEqual([
      "paintShading",
      "beginText",
      "setFont",
      "showText",
      "endText",
    ]);
  });

  it("🔴 the stroke colour and the line width are stated (§8.6.8, §8.4.3.2): Word's chart lines kept no colour (06 p63, 15/12/2026)", () => {
    const content =
      "0.5 w 0.267 0.447 0.769 RG 0 g 0.2 G 0 0 0 1 K /DeviceRGB CS 1 0 0 SC 0 1 0 SCN /Unknown CS 1 SC q /DeviceGray CS Q 0.3 SC";
    const doc = openPdfObjects(pdfWithContent(content));
    const ops = readPageOperators(doc, doc.readPages()[0]!).map((o) => [o.operator, o.operands]);
    // Failure value: the fill colour alone ([["setFillRGBColor", ["#000000"]]]), the width and the strokes dropped.
    expect(ops).toEqual([
      ["setLineWidth", [0.5]],
      ["setStrokeRGBColor", ["#4472c4"]],
      ["setFillRGBColor", ["#000000"]],
      ["setStrokeRGBColor", ["#333333"]],
      // CMYK black through the reader's conversion (`pdf-colour-ours.ts`), as a fill's `k`.
      ["setStrokeRGBColor", ["#2c2e35"]],
      // `CS` resets the stroke colour to the space's initial one, black (§8.6.8).
      ["setStrokeRGBColor", ["#000000"]],
      ["setStrokeRGBColor", ["#ff0000"]],
      ["setStrokeRGBColor", ["#00ff00"]],
      ["setStrokeColourUnknown", null],
      ["setStrokeColourUnknown", null],
      ["save", []],
      ["setStrokeRGBColor", ["#000000"]],
      ["restore", []],
      // Back to the unknown space after the Q: one component is no colour in it.
      ["setStrokeColourUnknown", null],
    ]);
  });

  it("gs states the fill opacity `ca` and the stroke opacity `CA` of its graphics state (§11.6.4.4)", () => {
    const doc = openPdfObjects(pdfWithContent("/GS0 gs", " /ExtGState << /GS0 << /ca 0.4 /CA 0.5 >> >>"));
    const ops = readPageOperators(doc, doc.readPages()[0]!).map((o) => [o.operator, o.operands]);
    // Failure value: [["setGState", [[["ca", 0.4]]]]], the stroke opacity dropped.
    expect(ops).toEqual([
      [
        "setGState",
        [
          [
            ["ca", 0.4],
            ["CA", 0.5],
          ],
        ],
      ],
    ]);
  });

  it("Q restores the font from before the q (§8.4.1)", () => {
    const doc = openPdfObjects(pdfWithContent("BT /F1 12 Tf q /F1 9 Tf Q (D) Tj ET"));
    const shown = readPageOperators(doc, doc.readPages()[0]!).find((o) => o.operator === "showText")!;
    expect(((shown.operands as unknown[][])[0]![0] as { unicode: string }).unicode).toBe("D");
  });
});

/** A one-page PDF whose /F1 is a Type0 font written vertically (`Identity-V`), with the content given. */
function pdfWithVerticalFont(content: string): Uint8Array {
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>",
    "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 7 0 R >>",
    "<< /Type /Font /Subtype /Type0 /BaseFont /Vertical /Encoding /Identity-V /DescendantFonts [6 0 R] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Vertical >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let file = "%PDF-1.7\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = file.length;
  let table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f\r\n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, "0")} 00000 n\r\n`;
  return Uint8Array.from(
    Buffer.from(
      `${file}${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`,
      "latin1",
    ),
  );
}

describe("ourOpsOfPage: vertical writing is not read as horizontal", () => {
  it("a glyph of an Identity-V font carries the vertical mark, a horizontal glyph does not", () => {
    const doc = openPdfObjects(pdfWithVerticalFont("BT /F1 12 Tf (AB) Tj ET BT /F2 12 Tf (C) Tj ET"));
    const shows = readPageOperators(doc, doc.readPages()[0]!).filter((o) => o.operator === "showText");
    const vertical = (shows[0]!.operands as unknown[][])[0]!;
    const horizontal = (shows[1]!.operands as unknown[][])[0]!;
    expect(vertical.every((g) => (g as { vmetric?: unknown }).vmetric === true)).toBe(true);
    expect(horizontal.some((g) => (g as { vmetric?: unknown }).vmetric === true)).toBe(false);
  });
});

// 🔴 An operator name comes from the FILE (hostile by default). A name that only exists on `Object.prototype` is not
// an operator we map: a bare lookup pushed `{ op: <a function or an object> }`, typed as a string but not one (found
// by the counter-review of the cleaning, 28/11/2026).
describe("ourOpsOfPage: an operator named after Object.prototype is not mapped", () => {
  it("`toString`, `__proto__`, `constructor`, `valueOf` give no operator, and every op name stays a string", () => {
    // `pdfWithVerticalFont` is only a convenient one-page document here: the content holds no text.
    const doc = openPdfObjects(pdfWithVerticalFont("q toString __proto__ constructor valueOf Q"));
    const ops = readPageOperators(doc, doc.readPages()[0]!);
    expect(ops.every((op) => typeof op.operator === "string")).toBe(true);
    expect(ops.map((op) => op.operator)).toEqual(["save", "restore"]);
  });
});
