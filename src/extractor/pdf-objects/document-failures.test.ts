/** What the document remembers of a read that FAILED (`document.ts#objectOf`), and what it must not (second counter-review
 *  of formes-1.0.2): a refusal that depends on the path an object was reached by is never kept as the object's own; and
 *  an object read while the decryptor is being built is never handed back unread by it. */
import { describe, expect, it } from "vitest";

import { readPageOperators } from "../pdf-ops-ours";
import { encryptPdf, type Rc4Security } from "../pdf-rc4-encryptor.test.support";
import { openPdfObjects } from "./document";
import { Choices } from "./pdf-syntax-writer.test.support";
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

/** A clear one-page PDF showing « Hello secret », its `/Info` (object 6) titled « Visible secret », encrypted with RC4
 *  (40 bits, empty passwords) by the test writer. */
function encryptedHello(): Uint8Array {
  const content = "BT /F1 12 Tf 72 700 Td (Hello secret) Tj ET";
  const clear = pdfOf(
    [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 612 792] >>",
      "<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      "<< /Title (Visible secret) >>",
    ],
    " /Info 6 0 R",
  );
  const security: Rc4Security = {
    revision: 2,
    lengthBits: 40,
    permissions: -4,
    userPassword: new Uint8Array(0),
    ownerPassword: new Uint8Array(0),
    id: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]),
  };
  return encryptPdf(clear, security, new Choices([0]));
}

/** `bytes` laid out again: every object (by number, its text from `obj` to `endobj`) and the trailer's text given to
 *  `edit`, which may change them or add objects; the table is written anew. */
function relaid(bytes: Uint8Array, edit: (objects: Map<number, string>, trailer: string) => string): Uint8Array {
  const text = Buffer.from(bytes).toString("latin1");
  const objects = new Map<number, string>();
  for (const match of text.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj\n/g)) objects.set(Number(match[1]), match[2]!);
  const trailer = /trailer\s*<<([\s\S]*)>>\s*startxref/.exec(text)![1]!;
  const newTrailer = edit(objects, trailer);
  const size = Math.max(...objects.keys()) + 1;
  let file = "%PDF-1.4\n";
  const offsets = new Map<number, number>();
  for (const [num, body] of [...objects].sort(([a], [b]) => a - b)) {
    offsets.set(num, file.length);
    file += `${num} 0 obj\n${body}\nendobj\n`;
  }
  const xrefAt = file.length;
  let table = `xref\n0 ${size}\n0000000000 65535 f\r\n`;
  for (let num = 1; num < size; num += 1) {
    const at = offsets.get(num);
    table += at === undefined ? "0000000000 00001 f\r\n" : `${String(at).padStart(10, "0")} 00000 n\r\n`;
  }
  const trailerText = newTrailer.replace(/\/Size \d+/, `/Size ${size}`);
  return Uint8Array.from(
    Buffer.from(`${file}${table}trailer\n<<${trailerText}>>\nstartxref\n${xrefAt}\n%%EOF\n`, "latin1"),
  );
}

/** The text a page reads, through the operator reader. */
function shownText(bytes: Uint8Array): string {
  const doc = openPdfObjects(bytes);
  return readPageOperators(doc, doc.readPages()[0]!)
    .filter((op) => op.operator === "showText")
    .flatMap((op) => (op.operands as [{ unicode?: string }[]])[0].map((glyph) => glyph.unicode ?? ""))
    .join("");
}

const hexOf = (bytes: Uint8Array): string => `<${Buffer.from(bytes).toString("hex")}>`;

describe("what the decryptor is built from is read without it (ISO 32000-1 §7.6.1, §7.5.5, §14.4)", () => {
  // The key is DERIVED from the `/Encrypt` dictionary's values and the trailer's `/ID`: they cannot be encrypted.
  // §7.6.1: the strings of the encryption dictionary are not encrypted; §7.5.5 and §14.4: `/ID` is a trailer entry,
  // and the file identifier enters the key (§7.6.3.3, Algorithm 2).
  it("the control: the encrypted file reads", () => {
    expect(shownText(encryptedHello())).toBe("Hello secret");
  });

  it("an indirect trailer /ID reads", () => {
    const bytes = relaid(encryptedHello(), (objects, trailer) => {
      const id = /\/ID\s*(\[[^\]]*\])/.exec(trailer)![1]!;
      objects.set(90, id);
      return trailer.replace(/\/ID\s*\[[^\]]*\]/, "/ID 90 0 R");
    });
    expect(Buffer.from(bytes).toString("latin1")).toContain("/ID 90 0 R");
    expect(shownText(bytes)).toBe("Hello secret");
  });

  /** The first string of object 90 (the `/ID` array), in hex. */
  const idHex = (doc: ReturnType<typeof openPdfObjects>): string => {
    const id = doc.resolve(ref(90));
    const first = id?.kind === "array" ? id.items[0] : undefined;
    return first?.kind === "string" ? Buffer.from(first.bytes).toString("hex") : "";
  };
  const ID_HEX = "0102030405060708090a0b0c0d0e0f10";

  it("an indirect trailer /ID is plain for good: read before and after the pages, the same bytes (§7.6.1, §14.4)", () => {
    const bytes = relaid(encryptedHello(), (objects, trailer) => {
      objects.set(90, /\/ID\s*(\[[^\]]*\])/.exec(trailer)![1]!);
      return trailer.replace(/\/ID\s*\[[^\]]*\]/, "/ID 90 0 R");
    });
    const before = openPdfObjects(bytes);
    expect(idHex(before)).toBe(ID_HEX);
    // Resolved FIRST, the /ID must not ask for the decryptor: the document still reads.
    before.readPages();
    expect(idHex(before)).toBe(ID_HEX);
    expect(shownText(bytes)).toBe("Hello secret");
    const after = openPdfObjects(bytes);
    after.readPages();
    expect(idHex(after)).toBe(ID_HEX);
  });

  it("an indirect /ID array that does not hold exactly two strings is decrypted like any object (§14.4)", () => {
    const bytes = relaid(encryptedHello(), (objects, trailer) => {
      objects.set(90, `[<${ID_HEX}>]`);
      return trailer.replace(/\/ID\s*\[[^\]]*\]/, "/ID 90 0 R");
    });
    const doc = openPdfObjects(bytes);
    doc.readPages();
    expect(idHex(doc)).not.toBe(ID_HEX);
  });

  it("indirect /O and /U values of the /Encrypt dictionary read", () => {
    const original = encryptedHello();
    const doc = openPdfObjects(original);
    const encrypt = doc.resolveDictionary(doc.readTrailer().get("Encrypt"))!;
    const string = (key: string): Uint8Array => {
      const value = doc.resolve(encrypt.get(key));
      return value?.kind === "string" ? value.bytes : new Uint8Array(0);
    };
    const encryptRef = doc.readTrailer().get("Encrypt") as { objectNumber: number };
    const bytes = relaid(original, (objects, trailer) => {
      objects.set(91, hexOf(string("O")));
      objects.set(92, hexOf(string("U")));
      objects.set(encryptRef.objectNumber, "<< /Filter /Standard /V 1 /R 2 /Length 40 /O 91 0 R /U 92 0 R /P -4 >>");
      return trailer;
    });
    expect(shownText(bytes)).toBe("Hello secret");
    // Plain for good: read after the build, the same bytes, never decrypted.
    const after = openPdfObjects(bytes);
    after.readPages();
    const bytesOf = (num: number): string => {
      const value = after.resolve(ref(num));
      return value?.kind === "string" ? Buffer.from(value.bytes).toString("hex") : "";
    };
    expect(bytesOf(91)).toBe(Buffer.from(string("O")).toString("hex"));
    expect(bytesOf(92)).toBe(Buffer.from(string("U")).toString("hex"));
  });
});

describe("an object read for the decryptor is decrypted when read for itself (fourth counter-review)", () => {
  /** The `/Title` of object 6, as text, read after the pages, as a reading does: the decryptor is built while the
   *  catalog is read. (Read FIRST, object 6 would be the object whose read asked for the decryptor, named by
   *  `/Encrypt` again: the loop `encrypt-reentrant` refuses, like `/O 1 0 R`.) */
  const titleOf = (bytes: Uint8Array): string => {
    const doc = openPdfObjects(bytes);
    doc.readPages();
    const value = doc.resolveDictionary(ref(6))?.get("Title");
    return value?.kind === "string" ? Buffer.from(value.bytes).toString("latin1") : "";
  };

  it("the control: the /Info title reads", () => {
    expect(titleOf(encryptedHello())).toBe("Visible secret");
  });

  // `/EncryptMetadata 6 0 R`: the build follows it (revision 2 ignores it for the key), reads object 6 without
  // decryption — and that plain read must not become object 6.
  it("an /Encrypt entry (/EncryptMetadata) naming the /Info: its title is still decrypted", () => {
    const original = encryptedHello();
    const doc = openPdfObjects(original);
    const encrypt = doc.resolveDictionary(doc.readTrailer().get("Encrypt"))!;
    const string = (key: string): Uint8Array => {
      const value = doc.resolve(encrypt.get(key));
      return value?.kind === "string" ? value.bytes : new Uint8Array(0);
    };
    const encryptRef = doc.readTrailer().get("Encrypt") as { objectNumber: number };
    const dict = `<< /Filter /Standard /V 1 /R 2 /Length 40 /O ${hexOf(string("O"))} /U ${hexOf(string("U"))} /P -4 /EncryptMetadata 6 0 R >>`;
    const bytes = relaid(original, (objects, trailer) => {
      objects.set(encryptRef.objectNumber, dict);
      return trailer;
    });
    expect(Buffer.from(bytes).toString("latin1")).toContain("/EncryptMetadata 6 0 R");
    expect(titleOf(bytes)).toBe("Visible secret");
  });
});

describe("a genuine loop — decrypting needed to read what the decryptor needs — is refused for security", () => {
  it("/Encrypt naming an object that sits in an encrypted object stream: encrypt-reentrant", () => {
    // Object 5, the `/O` string, lives in object stream 3: reading it means decoding a stream of the file, which the
    // decryptor being built must decrypt. Cross-reference stream 6 (never encrypted, §7.6.1) places it.
    const member = "(owner)";
    const head = "5 0 ";
    const objstm = `<< /Type /ObjStm /N 1 /First ${head.length} /Length ${head.length + member.length} >>\nstream\n${head}${member}\nendstream`;
    const bodies = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [] /Count 0 >>",
      objstm,
      "<< /Filter /Standard /V 1 /R 2 /O 5 0 R /U (u) /P -4 >>",
    ];
    let file = "%PDF-1.5\n";
    const offsets: number[] = [];
    bodies.forEach((body, i) => {
      offsets.push(file.length);
      file += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xrefAt = file.length;
    const row = (type: number, field: number, gen: number): number[] => [
      type,
      (field >>> 24) & 255,
      (field >>> 16) & 255,
      (field >>> 8) & 255,
      field & 255,
      (gen >>> 8) & 255,
      gen & 255,
    ];
    const data = Buffer.from([
      ...row(0, 0, 65535),
      ...offsets.map((offset) => row(1, offset, 0)).flat(),
      ...row(2, 3, 0),
      ...row(1, xrefAt, 0),
    ]);
    const xrefHead = `6 0 obj\n<< /Type /XRef /Size 7 /W [1 4 2] /Root 1 0 R /Encrypt 4 0 R /ID [<0102> <0102>] /Length ${data.length} >>\nstream\n`;
    const bytes = Uint8Array.from(
      Buffer.concat([
        Buffer.from(file + xrefHead, "latin1"),
        data,
        Buffer.from(`\nendstream\nendobj\nstartxref\n${xrefAt}\n%%EOF\n`, "latin1"),
      ]),
    );
    const doc = openPdfObjects(bytes);
    expect(reasonOf(() => doc.resolve(ref(1)))).toBe("encrypt-reentrant");
  });

  it("/Encrypt naming the very object being read first (/O 1 0 R, the catalog): encrypt-reentrant", () => {
    const bytes = pdfOf(
      [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [] /Count 0 >>",
        "<< /Filter /Standard /V 1 /R 2 /O 1 0 R /U (u) /P -4 >>",
      ],
      " /Encrypt 3 0 R /ID [<0102> <0102>]",
    );
    const doc = openPdfObjects(bytes);
    expect(reasonOf(() => doc.resolve(ref(1)))).toBe("encrypt-reentrant");
  });

  it("a /Length loop met during the build, the decryptor not in it, stays length-unresolved", () => {
    // `/V 4 0 R`, object 4 a stream whose `/Length` is itself: a loop of lengths, read for the build.
    const bytes = pdfOf(
      [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [] /Count 0 >>",
        "<< /Filter /Standard /V 4 0 R /R 2 /O (o) /U (u) /P -4 >>",
        "<< /Length 4 0 R >>\nstream\nq Q\nendstream",
      ],
      " /Encrypt 3 0 R /ID [<0102> <0102>]",
    );
    const doc = openPdfObjects(bytes);
    expect(reasonOf(() => doc.resolve(ref(1)))).toBe("length-unresolved");
  });

  // An /ID that names an object of the wrong kind does not make it plain: the catalog stays an object to decrypt.
  for (const [what, id] of [
    ["/ID 1 0 R (a dictionary)", "/ID 1 0 R"],
    ["/ID [1 0 R <0102>] (an element that is not a string)", "/ID [1 0 R <0102>]"],
  ] as const) {
    it(`${what}, the catalog: encrypt-reentrant`, () => {
      const bytes = pdfOf(
        [
          "<< /Type /Catalog /Pages 2 0 R >>",
          "<< /Type /Pages /Kids [] /Count 0 >>",
          "<< /Filter /Standard /V 1 /R 2 /O (o) /U (u) /P -4 >>",
        ],
        ` /Encrypt 3 0 R ${id}`,
      );
      const doc = openPdfObjects(bytes);
      expect(reasonOf(() => doc.resolve(ref(1)))).toBe("encrypt-reentrant");
    });
  }
});
