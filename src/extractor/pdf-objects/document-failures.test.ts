/** What the document remembers of a read that FAILED (`document.ts#objectOf`), and what it must not (second counter-review
 *  of formes-1.0.2): a refusal that depends on the path an object was reached by is never kept as the object's own; and
 *  an object read while the decryptor is being built is never handed back unread by it. */
import { describe, expect, it } from "vitest";

import { openPdfObjects } from "./document";
import { PdfObjectsRefusal } from "./refusal";

/** A PDF of the given objects (numbered from 1), the trailer's extra entries in `trailer`. */
function pdfOf(objects: readonly string[], trailer = ""): Uint8Array {
  let file = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, i) => {
    offsets.push(file.length);
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefAt = file.length;
  let table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f\r\n`;
  for (const offset of offsets) table += `${String(offset).padStart(10, "0")} 00000 n\r\n`;
  return Uint8Array.from(
    Buffer.from(
      `${file}${table}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${trailer} >>\nstartxref\n${xrefAt}\n%%EOF\n`,
      "latin1",
    ),
  );
}

const ref = (objectNumber: number) => ({ kind: "ref", objectNumber, generationNumber: 0 }) as const;

const reasonOf = (read: () => unknown): string | undefined => {
  try {
    read();
    return undefined;
  } catch (error) {
    if (error instanceof PdfObjectsRefusal) return error.reason;
    throw error;
  }
};

describe("a refusal that depends on the path is not the object's own", () => {
  // Objects 3 to 11 are streams whose `/Length` names the next one; object 12 is the integer 3. Read from object 3, the
  // chain of `/Length` reads is too deep (`MAX_REFERENCE_HOPS`, 8) and object 11 is refused `ref-hops`; read directly,
  // object 11 reads: its `/Length` is object 12.
  const chain = Array.from({ length: 9 }, (_, i) => `<< /Length ${i + 4} 0 R >>\nstream\nq Q\nendstream`);
  const bytes = pdfOf(["<< /Type /Catalog >>", "null", ...chain, "3"]);

  it("an object refused `ref-hops` deep in a chain still reads when reached directly", () => {
    const doc = openPdfObjects(bytes);
    expect(reasonOf(() => doc.resolve(ref(3)))).toBe("ref-hops");
    expect(doc.resolve(ref(11))).toMatchObject({ kind: "stream", length: 3 });
  });
});

describe("an object read while the decryptor is being built is not read without it", () => {
  // `/O 3 0 R`: the `/Encrypt` dictionary names an object, which is read while the decryptor is being built. Read
  // then without decryption, it was kept as if it were plain.
  const bytes = pdfOf(
    [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [] /Count 0 >>",
      "(owner)",
      "<< /Filter /Standard /V 1 /R 2 /O 3 0 R /U (u) /P -4 >>",
    ],
    " /Encrypt 4 0 R /ID [<0102> <0102>]",
  );

  it("the object is refused, never handed back as plain", () => {
    const doc = openPdfObjects(bytes);
    reasonOf(() => doc.resolve(ref(1)));
    expect(reasonOf(() => doc.resolve(ref(3)))).toBe("encrypt-reentrant");
  });
});
