/** The standard security handler of a PDF (ISO 32000-1 §7.6.3), to recover a stream exactly as it was written.
 *  WITHOUT ANY LIBRARY: this file only takes data (`StandardSecurity`), so our object reader decrypts without pulling
 *  pdf-lib into its graph; the reading of pdf-lib's model lives next door (`./pdf-decrypt-pdflib.ts`).
 *  NOT here: what the document SAYS about its encryption (`./pdf-decrypt-pdflib.ts` for pdf-lib,
 *  `./pdf-objects/document.ts#securityOf` for our reader), finding the image streams
 *  (`extractor/pdf-embedded-images.ts`), nor decoding pixels (`extractor/pdf-images.ts`).
 *  A PDF encrypted for its permissions only ("no copy", opens with no password) IS published.
 *
 *  WHY: `pdf-lib` opens an encrypted document but does not decrypt it. Without the original stream, republishing the
 *  image of an encrypted PDF goes through a re-encoding, several times larger and less faithful; with it, the
 *  republished image IS the original image, byte for byte.
 *
 *  Assumed scope: **the standard handler, EMPTY user password** — the documents that open without asking for
 *  anything. A document really protected by a password is not decrypted, and must not be: we abstain, the caller
 *  keeps its fallback.
 *
 *  ⚠️ AES (`/V` 4 or 5, crypt filters `AESV2`/`AESV3`, §7.6.5) IS NOT HANDLED: an implementation that cannot be
 *  checked against a real file would be a guess disguised as code. It is to be added with such a file as a fixture.
 *
 *  Algorithms 1, 2 and 5 of §7.6.3, as specified. No tuning, no guessed constant: the padding string below is the
 *  one of the standard, and the 50 iterations as well as the truncation to `Length/8` are its rules for `/R >= 3`.
 */

import { createHash } from "node:crypto";

/** The padding string of the standard handler (§7.6.3.3, Algorithm 2 step a) — 32 bytes. It serves as the password
 *  when the user has none. */
const PADDING = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00,
  0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

interface PdfDecryptor {
  /** The stream of object `(num, gen)` — its object number and generation number — decrypted. */
  decryptStream(num: number, gen: number, data: Uint8Array): Uint8Array;
}

/** What opening an encrypted document can give. Four cases, named:
 *  a plaintext document has nothing to decrypt; an EMPTY password
 *  decrypts; a REAL password is refused; an algorithm we do not handle
 *  leaves the caller on its fallback, without claiming anything else. */
export type DecryptOutcome =
  | { kind: "clear" }
  | { kind: "decryptor"; decryptor: PdfDecryptor }
  | { kind: "password-protected" }
  | { kind: "unsupported" };

/** The entries of the encryption dictionary the standard handler reads (§7.6.1 Table 20, §7.6.3.2 Table 21), under
 *  their key names. */
export interface StandardSecurity {
  /** `/V`, the algorithm. Only `1` and `2` (RC4) are handled here. */
  v: number;
  /** `/R`, the revision of the standard handler. */
  r: number;
  /** `/Length`, the key length in bits. */
  lengthBits: number;
  /** `/O`, the owner password string. */
  o: Uint8Array;
  /** `/P`, the permissions. */
  p: number;
  /** The first string of the trailer's `/ID`. */
  idFirst: Uint8Array;
  /** `/EncryptMetadata`, true when absent. */
  encryptMetadata: boolean;
  /** `/U`, the user password string. Serves ONLY to check that the user password is empty. */
  u: Uint8Array;
}

/** The MD5 digest of the parts, in order. */
const md5 = (...parts: Uint8Array[]): Uint8Array => {
  // eslint-disable-next-line sonarjs/hashing -- MD5 is mandated by the PDF standard security handler (key derivation), not chosen for security.
  const hash = createHash("md5");
  for (const part of parts) hash.update(part);
  return new Uint8Array(hash.digest());
};

/** `/P` as the four bytes Algorithm 2 hashes, low-order byte first (§7.6.3.3, step d). Real documents carry it
 *  negative, so its 32 bits are taken as a two's-complement integer: a value read past 2^31 would give a wrong key
 *  without anything saying so. */
const encodePermissions = (permissions: number): Uint8Array => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setInt32(0, permissions | 0, true);
  return bytes;
};

/** RC4, written here rather than borrowed from `node:crypto`: OpenSSL 3 puts it in
 *  its "legacy" provider, disabled by default, so `createDecipheriv`
 *  would fail depending on how Node was built. Twenty deterministic lines
 *  are worth more than a dependency on a build option. */
function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const state = new Uint8Array(256);
  for (let index = 0; index < 256; index++) state[index] = index;
  let swapIndex = 0;
  for (let index = 0; index < 256; index++) {
    swapIndex = (swapIndex + state[index]! + key[index % key.length]!) & 0xff;
    [state[index], state[swapIndex]] = [state[swapIndex]!, state[index]!];
  }
  const output = new Uint8Array(data.length);
  let first = 0;
  let second = 0;
  for (let offset = 0; offset < data.length; offset++) {
    first = (first + 1) & 0xff;
    second = (second + state[first]!) & 0xff;
    [state[first], state[second]] = [state[second]!, state[first]!];
    output[offset] = data[offset]! ^ state[(state[first]! + state[second]!) & 0xff]!;
  }
  return output;
}

/** Algorithm 2 (§7.6.3.3): the encryption key, computed from an EMPTY user password — hence from the padding string
 *  alone. */
function computeEncryptionKey(security: StandardSecurity): Uint8Array {
  const keyLength = security.r === 2 ? 5 : Math.floor(security.lengthBits / 8);
  const parts: Uint8Array[] = [PADDING, security.o, encodePermissions(security.p), security.idFirst];
  if (security.r >= 4 && !security.encryptMetadata) parts.push(new Uint8Array([0xff, 0xff, 0xff, 0xff]));
  let hash = md5(...parts);
  if (security.r >= 3) {
    // 50 iterations over the first n bytes of the key, not over the whole digest (step h).
    for (let iteration = 0; iteration < 50; iteration++) hash = md5(hash.subarray(0, keyLength));
  }
  return hash.subarray(0, keyLength);
}

/** Algorithms 4 and 5 (§7.6.3.4): the `/U` value that an EMPTY password would produce. If it does not match the
 *  document's, a real password exists — and it is the ONLY way to know: nothing in the dictionary says "protected".
 *  Without this check, we would decrypt with a wrong key and return plausible, wrong bytes. */
function isUserPasswordEmpty(security: StandardSecurity, key: Uint8Array): boolean {
  if (security.r === 2) return rc4(key, PADDING).every((byte, index) => byte === security.u[index]);
  let digest = md5(PADDING, security.idFirst);
  digest = rc4(key, digest);
  for (let round = 1; round <= 19; round++) {
    const roundKey = key.map((byte) => byte ^ round);
    digest = rc4(roundKey, digest);
  }
  // Only the leading 16 bytes: the standard leaves the following 16 arbitrary, and real producers put anything there.
  return digest.subarray(0, 16).every((byte, index) => byte === security.u[index]);
}

/** Is the algorithm one this handler implements: `/V` 1 or 2 (RC4) and `/R` 2 to 4? `/V` 4 and 5 go through crypt
 *  filters (AES): not handled, see the header. `/V` 0 is not a valid value. */
const isHandledAlgorithm = (security: StandardSecurity): boolean =>
  (security.v === 1 || security.v === 2) && (security.r === 2 || security.r === 3 || security.r === 4);

/** The decryptor of a handled algorithm, `undefined` for any other. */
function createStandardDecryptor(security: StandardSecurity): PdfDecryptor | undefined {
  if (!isHandledAlgorithm(security)) return undefined;
  const key = computeEncryptionKey(security);
  return { decryptStream: (num, gen, data) => rc4(computeObjectKey(key, num, gen), data) };
}

/** Algorithm 1 (§7.6.2): the key of one object. The encryption key, then the three low-order bytes of the object number
 *  and the two low-order bytes of the generation number, low-order byte first, hashed; at most 16 bytes (step d). */
function computeObjectKey(key: Uint8Array, num: number, gen: number): Uint8Array {
  const extended = new Uint8Array(key.length + 5);
  extended.set(key, 0);
  extended[key.length] = num & 0xff;
  extended[key.length + 1] = (num >> 8) & 0xff;
  extended[key.length + 2] = (num >> 16) & 0xff;
  extended[key.length + 3] = gen & 0xff;
  extended[key.length + 4] = (gen >> 8) & 0xff;
  return md5(extended).subarray(0, Math.min(key.length + 5, 16));
}

/** What the standard handler can do with this security. Separate from the pdf-lib reading (`./pdf-decrypt-pdflib.ts`)
 *  so it can be exercised on a FABRICATED security: tampering with `/U` produces exactly what the code sees for a
 *  document protected by a real password. */
export function evaluateStandardSecurity(security: StandardSecurity): DecryptOutcome {
  if (!isHandledAlgorithm(security)) return { kind: "unsupported" };
  const key = computeEncryptionKey(security);
  // ORDER MATTERS: an unhandled algorithm says NOTHING about the password, so
  // it must never be reported as "protected". Only a case we know how to
  // check can conclude.
  if (!isUserPasswordEmpty(security, key)) return { kind: "password-protected" };
  const decryptor = createStandardDecryptor(security);

  return decryptor === undefined ? { kind: "unsupported" } : { kind: "decryptor", decryptor };
}
