/** What a pdf-lib document says about its own encryption (ISO 32000-1 §7.6.1) — the ONE place that reads pdf-lib's
 *  object model for decryption, so that the decryption itself (`./pdf-decrypt.ts`) carries no library at all and our
 *  object reader can decrypt without pulling pdf-lib into its graph.
 *  Decides: nothing. It translates pdf-lib's `PDFDict`/`PDFString`/`PDFNumber` into the plain `StandardSecurity`
 *  data the standard handler takes, and names the three cases a document can be in (clear, readable,
 *  unsupported).
 *  NOT here: the standard security handler and its keys (`./pdf-decrypt.ts`), finding the image streams
 *  (`./pdf-embedded-images.ts`), decoding pixels (`./pdf-images.ts`). */

import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFString, type PDFDocument } from "@cantoo/pdf-lib";

import { evaluateStandardSecurity, type DecryptOutcome, type StandardSecurity } from "./pdf-decrypt";

/** The bytes of a string entry of the dictionary, literal or hexadecimal; `undefined` for anything else. */
const readStringEntry = (dict: PDFDict, key: string): Uint8Array | undefined => {
  const value = dict.get(PDFName.of(key));
  if (value instanceof PDFHexString || value instanceof PDFString) return value.asBytes();
  return undefined;
};

/** A number entry of the dictionary; `undefined` for anything else. */
const readNumberEntry = (dict: PDFDict, key: string): number | undefined => {
  const value = dict.get(PDFName.of(key));
  return value instanceof PDFNumber ? value.asNumber() : undefined;
};

/**
 * What the document says about its encryption, and what can be done with it.
 *
 * ⚠️ The document must have been loaded with `ignoreEncryption: true`, otherwise
 * `pdf-lib` refuses to open it before this function can say anything about it.
 */
export function readStandardSecurity(doc: PDFDocument): StandardSecurity | "clear" | "unsupported" {
  const context = doc.context as unknown as {
    lookup: (value: unknown) => unknown;
    trailerInfo: { Encrypt?: unknown; ID?: unknown };
  };
  const encryptEntry = context.trailerInfo.Encrypt;
  if (encryptEntry === undefined) return "clear";
  const encryptDictionary = context.lookup(encryptEntry);
  if (!(encryptDictionary instanceof PDFDict)) return "unsupported";
  if (encryptDictionary.get(PDFName.of("Filter"))?.toString() !== "/Standard") return "unsupported";

  const idArray = context.lookup(context.trailerInfo.ID);
  const idFirst = idArray instanceof PDFArray ? idArray.get(0) : undefined;
  const o = readStringEntry(encryptDictionary, "O");
  const u = readStringEntry(encryptDictionary, "U");
  const p = readNumberEntry(encryptDictionary, "P");
  if (o === undefined || u === undefined || p === undefined) return "unsupported";
  if (!(idFirst instanceof PDFHexString || idFirst instanceof PDFString)) return "unsupported";

  return {
    v: readNumberEntry(encryptDictionary, "V") ?? 0,
    r: readNumberEntry(encryptDictionary, "R") ?? 0,
    lengthBits: readNumberEntry(encryptDictionary, "Length") ?? 40,
    o,
    u,
    p,
    idFirst: idFirst.asBytes(),
    encryptMetadata: encryptDictionary.get(PDFName.of("EncryptMetadata"))?.toString() !== "false",
  };
}

/** What can be done with the document's encryption: nothing to decrypt, a decryptor, a refusal, or an abstention. */
export function openDecryptorFor(doc: PDFDocument): DecryptOutcome {
  const security = readStandardSecurity(doc);
  if (security === "clear") return { kind: "clear" };
  if (security === "unsupported") return { kind: "unsupported" };
  return evaluateStandardSecurity(security);
}
