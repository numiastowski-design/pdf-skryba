/** The SCOPE of a form's resources is its path from the page, and two different paths never make the same key (review
 *  of formes-1.0.2). A page form named `a/form:b` (the name `/a#2Fform:b`, §7.3.5) and the form `b` drawn by the page
 *  form `a` used to share the scope `form:a/form:b`: the `/F1` of one answered for the `/F1` of the other. */
import { describe, expect, it } from "vitest";

import { openPdfObjects } from "./pdf-objects/document";
import { readPageOperators } from "./pdf-ops-ours";
import { readPageFontFacts } from "./pdf-symbol-page";

/** A page drawing `/a#2Fform:b` (a form showing text in Helvetica) and `/a` (a form drawing `/b`, which shows text in
 *  Courier); both name their font `/F1`. */
function pdfWithCollidingScopes(): Uint8Array {
  const stream = (dict: string, body: string): string =>
    `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
  const form = (resources: string, body: string): string =>
    stream(`/Type /XObject /Subtype /Form /BBox [0 0 612 792] /Resources << ${resources} >>`, body);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>",
    "<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /XObject << /a#2Fform:b 5 0 R /a 6 0 R >> >> >>",
    stream("", "/a#2Fform:b Do /a Do"),
    form("/Font << /F1 8 0 R >>", "BT /F1 12 Tf 72 700 Td (Slash) Tj ET"),
    form("/XObject << /b 7 0 R >>", "/b Do"),
    form("/Font << /F1 9 0 R >>", "BT /F1 12 Tf 72 600 Td (Nested) Tj ET"),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
  ];
  let file = "%PDF-1.4\n";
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

describe("a form's scope is unambiguous", () => {
  const doc = openPdfObjects(pdfWithCollidingScopes());
  const page = doc.readPages()[0]!;

  it("the two forms' fonts get two keys, each read in its own resources", () => {
    const keys = readPageOperators(doc, page)
      .filter((op) => op.operator === "setFont")
      .map((op) => (op.operands as [string, number])[0]);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
    const facts = readPageFontFacts(doc, page);
    for (const key of keys) expect(facts.has(key)).toBe(true);
    expect(new Set(keys.map((key) => facts.get(key)))).toHaveProperty("size", 2);
  });
});
