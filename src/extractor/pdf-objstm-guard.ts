/** A guard in front of `pdf-lib` for the one path that still lets it open a whole file (`pdf-scanned.ts`, which slices
 *  pages into small PDFs).
 *  Decides: whether the streams `pdf-lib` inflates while it LOADS a file — object streams and cross-reference streams — decompress
 *  within bounds, by reading the RAW BYTES, not the cross-reference table: `pdf-lib` reads the body sequentially and inflates every
 *  such stream it meets, referenced or not, and decrypts before it inflates.
 *  How: the file is cut at each `>> stream` (the end of a stream dictionary and its keyword, ISO 32000-1 §7.3.8.1, which a string
 *  inside the dictionary cannot
 *  fake as a bare word could); the text since the previous stream — every object between, whole — is the dictionary region. It is
 *  decoded (`#xx` escapes) and read BROADLY: any `/Type` that is `/ObjStm`, `/XRef` or not a plain name makes the stream counted,
 *  and any `/Filter` that is not one lone Flate refuses the file. A counted stream is inflated in a sink that keeps nothing, so the
 *  memory stays constant. In an encrypted file the bytes come from OUR reader, which decrypts them, for every object header of the
 *  region (a fake header in a string cannot hide the real one). Every other stream — a Flate page image — is skipped: a large scan
 *  costs nothing here. Each byte is looked at about once: the scan jumps over a stream's data to its `endstream`.
 *  🔴 LIMIT, written: this is a byte scan that imitates what `pdf-lib` decides by parsing, and forms such as a string holding
 *  `stream`, NUL between tokens or an indirect `/Filter` were each closed by reading MORE broadly. It errs by excess (a false
 *  refusal is possible, a region read too widely) but a form we did not foresee can still pass. The clean fix is a PDF writer
 *  of our own.
 *  NOT here: what an object stream contains, the PDF vocabulary, the ceilings and the decryption — they belong to the reader and
 *  reach the gate through `ObjectStreamSource` (`extractor/pdf-objstm-source.ts`). The gate holds the byte scan and nothing
 *  else, which is what makes it a gate: it can stand in front of a reader it knows nothing about. */

import { createInflate } from "node:zlib";

/**
 * WHAT THE READER LENDS THE GATE. The gate reads bytes; everything that needs to know what a PDF IS comes from here —
 * the two ceilings (they live in the reader's own register, `pdf-objects/bounds.ts`, and are not scattered), the
 * decryption of an encrypted file's streams, and the refusal the reader raises so that its callers keep catching the
 * one class they always caught.
 */
export interface ObjectStreamSource {
  /** The file's trailer declares an `/Encrypt` (ISO 32000-1 §7.6.1). */
  readonly isEncrypted: boolean;
  /** Bytes one stream may decode to. */
  readonly maxDecodedStreamBytes: number;
  /** Bytes all the counted streams may decode to, together. */
  readonly maxDocumentBytes: number;
  /** The streams OUR reader decrypts for the object headers of `region`, in an encrypted file. */
  decryptedStreams: (region: string) => Uint8Array[];
  /** The reader's own refusal. The gate never names a reader's vocabulary, so it asks for the error instead of building it. */
  refuse: (reason: "filter-unsupported" | "document-too-large") => Error;
}

/** The white-space characters of ISO 32000-1 §7.2.2 (Table 1), which may sit between the end of a dictionary and the
 *  stream keyword, as `pdf-lib` reads them. */
const WHITESPACE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);

/** The next `>> stream` at or after `from` — whitespace and comments allowed between — as `dictEnd` (just after the `>>`) and `keywordAt`.
 *  Written by hand, not as a regex: `(?:…|%[^\r\n]*[\r\n])*` backtracked quadratically on a file made of `>>%`. The end of a
 *  comment is cached, so a run of comments with no line ending is read once. */
function createStreamKeywordFinder(
  text: string,
): (from: number) => { readonly dictEnd: number; readonly keywordAt: number } | undefined {
  let commentEnd = -1;
  const findCommentEnd = (start: number): number => {
    if (commentEnd >= start) return commentEnd;
    let offset = start;
    while (offset < text.length && text.charCodeAt(offset) !== 0x0a && text.charCodeAt(offset) !== 0x0d) offset += 1;
    commentEnd = offset;
    return offset;
  };
  /** The first offset at or after `start` that is neither white space nor inside a comment. */
  const skipWhitespaceAndComments = (start: number): number => {
    let offset = start;
    for (;;) {
      const charCode = text.charCodeAt(offset);
      if (WHITESPACE.has(charCode)) offset += 1;
      else if (charCode === 0x25) offset = findCommentEnd(offset);
      else return offset;
    }
  };
  return (from) => {
    for (
      let dictionaryEnd = text.indexOf(">>", from);
      dictionaryEnd >= 0;
      dictionaryEnd = text.indexOf(">>", dictionaryEnd + 1)
    ) {
      const offset = skipWhitespaceAndComments(dictionaryEnd + 2);
      if (text.startsWith("stream", offset)) return { dictEnd: dictionaryEnd + 2, keywordAt: offset };
    }
    return undefined;
  };
}

/** The text with every `#xx` name escape (§7.3.5) replaced by its character. */
const decodeNameEscapes = (text: string): string =>
  text.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));

/** A stream `pdf-lib` inflates when it loads a file, or whose kind we cannot tell: some `/Type` of the region names `/ObjStm` or `/XRef`,
 *  or is not a plain name (an indirect reference, `/Type 7 0 R` or `/Type 7 0R`, which `pdf-lib` follows and we do not). The key must END
 *  at `/Type`: the value `/Type1` of `/Subtype` is a font, not a type key. */
function isLoadTimeStream(region: string): boolean {
  for (const found of region.matchAll(/\/Type(?=[\s\0/<[(%>])[\s\0]*(\/[^\s\0/<>[\]()%]*)?/g)) {
    const name = found[1];
    if (name === undefined || name === "/ObjStm" || name === "/XRef") return true;
  }
  return false;
}

/** The filters of a counted region: each is exactly one `FlateDecode` (`/Standard` is the encryption handler's name, not a filter of a
 *  stream), or the file is refused (a chain, LZW, ASCIIHex in front of Flate, or a filter not written in the dictionary at all,
 *  `/Filter 9 0 R`: we cannot count what `pdf-lib` would decode). */
function assertLoneFlate(region: string, source: ObjectStreamSource): void {
  for (const found of region.matchAll(/\/Filter[\s\0]*(\[[^\]]{0,1000}\]|\/[A-Za-z0-9]+)?/g)) {
    const names = found[1]?.match(/\/[A-Za-z0-9]+/g) ?? [];
    if (names.length !== 1 || !/^\/(?:FlateDecode|Fl|Standard)$/.test(names[0]))
      throw source.refuse("filter-unsupported");
  }
}

/** Where the data of the stream whose keyword starts at `at` begins: after the keyword, optional spaces, then CR LF, LF or a lone CR (the
 *  three endings `pdf-lib` accepts). `undefined` when the word is not followed by a line ending (it is not a stream keyword). */
function findStreamDataStart(text: string, at: number): number | undefined {
  let offset = at + "stream".length;
  while (text.charCodeAt(offset) === 0x20) offset += 1;
  if (text.charCodeAt(offset) === 0x0d) return text.charCodeAt(offset + 1) === 0x0a ? offset + 2 : offset + 1;
  return text.charCodeAt(offset) === 0x0a ? offset + 1 : undefined;
}

/** Where the data of a stream ends: the later of the first `endstream` and the declared `/Length`, since `pdf-lib` trusts a correct length and
 *  reads past an `endstream` inside the data. Inflating stops by itself at the end of the zlib stream, so too much is harmless. */
function findStreamDataEnd(text: string, region: string, start: number): number {
  const end = text.indexOf("endstream", start);
  const declared = /\/Length[\s\0]+(\d+)(?![\s\0]+\d+[\s\0]+R)/.exec(region)?.[1];
  return Math.min(
    text.length,
    Math.max(end < 0 ? text.length : end, declared === undefined ? 0 : start + Number(declared)),
  );
}

/** How many bytes `data` inflates to, counted and not kept, stopping as soon as the count passes `limit` (then it is above `limit`). A
 *  stream that errors counts what it had inflated or its own length, whichever is larger: a corrupt checksum does not hide a bomb. */
function measureInflatedLength(data: Uint8Array, limit: number): Promise<number> {
  return new Promise((resolve) => {
    const inflate = createInflate();
    let inflatedBytes = 0;
    inflate.on("data", (chunk: Buffer) => {
      inflatedBytes += chunk.length;
      if (inflatedBytes > limit) {
        inflate.destroy();
        resolve(inflatedBytes);
      }
    });
    inflate.on("end", () => resolve(inflatedBytes));
    inflate.on("error", () => resolve(Math.max(inflatedBytes, data.length)));
    inflate.end(data);
  });
}

/** Refuses a file whose load-time streams decompress past the bounds the reader lends the gate: one stream past
 *  `maxDecodedStreamBytes`, or all of them past `maxDocumentBytes` (`document-too-large`). The source is OUR reader's view of the
 *  same file; it decrypts the streams of an encrypted file, which the gate cannot inflate as they are. */
export async function assertObjectStreamsBounded(bytes: Uint8Array, source: ObjectStreamSource): Promise<void> {
  const { maxDecodedStreamBytes, maxDocumentBytes } = source;
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1");
  const isEncrypted = source.isEncrypted;
  let total = 0;
  let regionStart = 0;
  const nextKeyword = createStreamKeywordFinder(text);
  let resumeAt = 0;
  for (let found = nextKeyword(resumeAt); found !== undefined; found = nextKeyword(resumeAt)) {
    const keywordAt = found.keywordAt;
    const start = findStreamDataStart(text, keywordAt);
    // `>> stream` with no line ending after it is a keyword `pdf-lib` accepts, or the text of a string: we cannot tell which, and a real
    // file always has the line ending (ISO 32000-1 §7.3.8.1).
    if (start === undefined) throw source.refuse("filter-unsupported");
    const region = decodeNameEscapes(text.slice(regionStart, found.dictEnd));
    const stopAt = findStreamDataEnd(text, region, start);
    regionStart = stopAt;
    // The scan continues after this stream's data, which may hold anything, `>> stream` included.
    resumeAt = stopAt;
    if (!isLoadTimeStream(region)) continue;
    assertLoneFlate(region, source);
    // A cross-reference stream is never encrypted (ISO 32000-1 §7.6.1), so it is counted as it is.
    const isReadThroughReader = isEncrypted && !/\/XRef(?![A-Za-z0-9])/.test(region);
    const streamDatas = isReadThroughReader ? source.decryptedStreams(region) : [bytes.subarray(start, stopAt)];
    for (const data of streamDatas) {
      const size = await measureInflatedLength(data, Math.min(maxDecodedStreamBytes, maxDocumentBytes - total));
      total += size;
      if (size > maxDecodedStreamBytes || total > maxDocumentBytes) throw source.refuse("document-too-large");
    }
  }
}
