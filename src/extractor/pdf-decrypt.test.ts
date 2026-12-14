/** 🔴 On an encrypted PDF (RC4 128 bits, R=3, empty password): `fixtures/pdf/59-Document-Chiffre-RC4.pdf`, made up and encrypted by a
 *  third-party tool (qpdf, through its generator). The real encrypted documents handed over to us are held by the application's tests. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ReaderError } from "doc-ir";
import { extractPdf } from "./pdf";
import { evaluateStandardSecurity } from "./pdf-decrypt";
import { openPdfObjects, readStandardSecurity } from "./pdf-objects/document";
import { encryptedPdf, passwordProtectedPdf } from "./pdf-password-protected.test.support";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => new Uint8Array(readFileSync(join(here, "../../fixtures", name)));
/** A made-up document that was never encrypted: the witness of « clear ». */
const CLAIR = "pdf/11-Brochure-Deux-Colonnes.pdf";
/** The JPEG the generator of the encrypted fixture embeds, as a file: what a right decryption must give back. */
const EMBEDDED_JPEG = "jpeg/ours-420-64x48.jpg";

/** What a document's trailer says about its encryption, read by our object reader: the encryption dictionary and the
 *  `/ID` are never encrypted (ISO 32000-1 §7.6.1). `undefined` for a document in the clear. */
const securityOf = (bytes: Uint8Array) => {
  const doc = openPdfObjects(bytes);
  return readStandardSecurity(doc, doc.readTrailer());
};

describe("déchiffrement standard d'un PDF", () => {
  it("🔴 rend les JPEG d'origine, octet pour octet", async () => {
    const bytes = encryptedPdf();
    const security = securityOf(bytes);
    if (security === undefined) throw new Error("fixture must be encrypted");
    const outcome = evaluateStandardSecurity(security);
    expect(outcome.kind, "RC4 128 bits, R=3, empty password: this case must be handled").toBe("decryptor");
    if (outcome.kind !== "decryptor") return;

    // Every object of the file, read by our object reader; a stream's STORED bytes are the file's own, at its offset.
    const doc = openPdfObjects(bytes);
    const size = doc.readTrailer().get("Size");
    const stored: Uint8Array[] = [];
    const jpegs: Uint8Array[] = [];
    for (let objectNumber = 1; objectNumber < (size?.kind === "number" ? size.value : 0); objectNumber++) {
      const obj = doc.resolve({ kind: "ref", objectNumber, generationNumber: 0 });
      if (obj?.kind !== "stream") continue;
      const subtype = obj.dictionary.get("Subtype");
      if (subtype?.kind !== "name" || subtype.value !== "Image") continue;
      // `/Filter` may be a NAME or an ARRAY of names: here `[ /DCTDecode ]`.
      const filter = doc.resolve(obj.dictionary.get("Filter"));
      const names = filter?.kind === "array" ? filter.items : [filter];
      if (!names.some((name) => name?.kind === "name" && name.value === "DCTDecode")) continue;
      const contents = bytes.slice(obj.start, obj.start + obj.length);
      stored.push(contents);
      jpegs.push(outcome.decryptor.decryptStream(objectNumber, 0, contents));
    }

    expect(jpegs.length, "the fixture carries one JPEG").toBe(1);
    const original = fixture(EMBEDDED_JPEG);
    // The stored stream is NOT the JPEG: without this, a file that was never encrypted would pass the comparison below.
    expect(Buffer.from(stored[0]!).equals(Buffer.from(original)), "the stored stream must be encrypted").toBe(false);
    expect(Buffer.from(stored[0]!.slice(0, 3)).toString("hex")).not.toBe("ffd8ff");
    for (const jpeg of jpegs) {
      expect(Buffer.from(jpeg.slice(0, 3)).toString("hex"), "the header of a JPEG").toBe("ffd8ff");
      // And the END, or a decryption right on the first bytes only would pass: `ffd9` is the end-of-image marker.
      expect(Buffer.from(jpeg.slice(-2)).toString("hex"), "the end-of-image marker").toBe("ffd9");
    }
    // The original file, byte for byte: decrypting re-encodes nothing.
    expect(jpegs.map((jpeg) => jpeg.length)).toEqual([original.length]);
    expect(Buffer.from(jpegs[0]!).equals(Buffer.from(original))).toBe(true);
  });

  it("un document en clair est reconnu comme tel, et n'est pas déchiffré", async () => {
    expect(securityOf(fixture(CLAIR))).toBeUndefined();
  });

  it("🔴 un VRAI mot de passe est reconnu et REFUSÉ, jamais déchiffré avec une clé fausse", async () => {
    // The same document with a falsified `/U`: exactly what the code sees in front of a document whose user password
    // is not empty.
    const security = securityOf(encryptedPdf());
    expect(security).toBeDefined();
    if (security === undefined) return;

    // As it stands the empty password fits, or the next assertion would say nothing.
    expect(evaluateStandardSecurity(security).kind).toBe("decryptor");

    const u = Uint8Array.from(security.u);
    u[0] = u[0]! ^ 0xff; // one byte is enough to invalidate the empty password
    expect(evaluateStandardSecurity({ ...security, u }).kind).toBe("password-protected");
    // `/R` 3 is handled: a wrong `/U` still concludes "password-protected".
    expect(evaluateStandardSecurity({ ...security, v: 2, r: 3, u }).kind).toBe("password-protected");
  });

  it("an unhandled `/R` is unsupported BEFORE any password verdict, even with a wrong `/U`", async () => {
    const security = securityOf(encryptedPdf());
    if (security === undefined) throw new Error("fixture must be encrypted");
    const u = Uint8Array.from(security.u);
    u[0] = u[0]! ^ 0xff;
    expect(evaluateStandardSecurity({ ...security, v: 2, r: 5, u }).kind).toBe("unsupported");
    expect(evaluateStandardSecurity({ ...security, v: 2, r: 1, u }).kind).toBe("unsupported");
  });

  /** A WHOLE FILE, not a made-up object. `/U` is written in hexadecimal in the bytes of the PDF (`/U <e270…>`), so
   *  changing ONE digit keeps the exact length: the cross-reference table stays valid and the file stays a legitimate
   *  PDF, only protected by a password nobody has (`pdf-password-protected.test.support.ts`). */
  it("🔴 un document réellement protégé est REFUSÉ, pas publié à moitié", async () => {
    const original = encryptedPdf();
    const protege = passwordProtectedPdf();
    expect(protege.length, "the length must not move, or the PDF would be broken").toBe(original.length);
    expect(Buffer.from(protege).equals(Buffer.from(original)), "the protected file must differ").toBe(false);

    // The original file does extract: without this, the refusal below could come from anything else.
    await expect(extractPdf(original)).resolves.toBeDefined();

    await expect(extractPdf(protege)).rejects.toMatchObject({
      code: "DOCUMENT_PASSWORD_PROTECTED",
    });
    await expect(extractPdf(passwordProtectedPdf())).rejects.toBeInstanceOf(ReaderError);
  });
});
