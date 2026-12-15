/**
 * The axial gradient of a pattern fill (`pdf-shading-ours.ts`), read from a one-page PDF whose page resources name the
 * pattern `/P1`. ISO 32000-1 §8.7.3.3 (shading patterns), §8.7.4.5.3 (axial shadings), §7.10.3-4 (functions 2 and 3).
 * The stitched function is 05-libya p3's /P56 (Word, a shape's gradient): four pieces, each encoded backwards.
 */
import { describe, expect, it } from "vitest";

import { openPdfObjects } from "./pdf-objects/document";
import { readAxialPattern } from "./pdf-shading-ours";

/** A one-page PDF whose resources hold `/Pattern << /P1 <pattern> >>`. */
function pdfWithPattern(pattern: string): Uint8Array {
  const bodies = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>",
    "<< /Type /Page /Parent 2 0 R /Resources << /Pattern << /P1 5 0 R >> >> /Contents 4 0 R >>",
    "<< /Length 0 >>\nstream\n\nendstream",
    pattern,
  ];
  let file = "%PDF-1.4\n";
  const offsets: number[] = [];
  bodies.forEach((body, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = file.length;
  let table = `xref\n0 ${bodies.length + 1}\n0000000000 65535 f\r\n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, "0")} 00000 n\r\n`;
  return Uint8Array.from(
    Buffer.from(
      `${file}${table}trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`,
      "latin1",
    ),
  );
}

const read = (pattern: string) => {
  const doc = openPdfObjects(pdfWithPattern(pattern));
  return readAxialPattern(doc, doc.readPages()[0]?.resources, "P1");
};

const LINEAR = "<< /FunctionType 2 /Domain [0 1] /C0 [1 0 0] /C1 [0 0 1] /N 1 >>";
const axial = (fn: string, extra = "") =>
  `<< /PatternType 2 ${extra} /Shading << /ShadingType 2 /ColorSpace /DeviceRGB /Coords [10 20 10 60] /Extend [true true] /Function ${fn} >> >>`;

describe("readAxialPattern", () => {
  it("reads an axis, an identity matrix and the two stops of a linear function", () => {
    expect(read(axial(LINEAR))).toEqual({
      from: { x: 10, y: 20 },
      to: { x: 10, y: 60 },
      matrix: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
      stops: [
        { offset: 0, color: "#ff0000" },
        { offset: 1, color: "#0000ff" },
      ],
    });
  });

  it("reads a stitching function piece by piece, a backwards /Encode read backwards (Word's, 05-libya p3 /P56)", () => {
    const piece = (c0: string, c1: string) => `<< /FunctionType 2 /Domain [0 1] /C0 [${c0}] /C1 [${c1}] /N 1 >>`;
    const stitched = `<< /FunctionType 3 /Domain [0 1] /Bounds [0.5] /Encode [1 0 1 0] /Functions [${piece("0 0 0", "1 1 1")} ${piece("1 0 0", "0 1 0")}] >>`;
    // Failure value: the first piece read forwards gives black at 0, the Encode ignored.
    expect(read(axial(stitched))?.stops).toEqual([
      { offset: 0, color: "#ffffff" },
      { offset: 0.5, color: "#000000" },
      { offset: 0.5, color: "#00ff00" },
      { offset: 1, color: "#ff0000" },
    ]);
  });

  it("samples an exponential function whose exponent is not 1", () => {
    const stops = read(axial("<< /FunctionType 2 /Domain [0 1] /C0 [0 0 0] /C1 [1 1 1] /N 2 >>"))?.stops;
    expect(stops).toHaveLength(9);
    expect(stops?.[4]).toEqual({ offset: 0.5, color: "#404040" });
  });

  it("carries the pattern's /Matrix", () => {
    expect(read(axial(LINEAR, "/Matrix [2 0 0 2 5 7]"))?.matrix).toEqual({ a: 2, b: 0, c: 0, d: 2, e: 5, f: 7 });
  });

  it("reads none of what it does not draw: a tiling pattern, a radial shading, an axis not extended, one function per component", () => {
    expect(read("<< /PatternType 1 /PaintType 1 /TilingType 1 >>")).toBeUndefined();
    expect(read(axial(LINEAR).replace("/ShadingType 2", "/ShadingType 3"))).toBeUndefined();
    expect(read(axial(LINEAR).replace("/Extend [true true]", "/Extend [true false]"))).toBeUndefined();
    expect(read(axial(LINEAR).replace("/Extend [true true]", ""))).toBeUndefined();
    expect(read(axial(`[${LINEAR} ${LINEAR} ${LINEAR}]`))).toBeUndefined();
    expect(read(axial("<< /FunctionType 4 /Domain [0 1] >>"))).toBeUndefined();
  });

  it("reads none past its bounds: stitching nested too deep", () => {
    let nested = LINEAR;
    for (let depth = 0; depth < 5; depth += 1)
      nested = `<< /FunctionType 3 /Domain [0 1] /Bounds [] /Encode [0 1] /Functions [${nested}] >>`;
    expect(read(axial(nested))).toBeUndefined();
  });
});
