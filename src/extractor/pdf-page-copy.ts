/** Some pages of a PDF written as a new, small PDF of their own (ISO 32000-1 §7.5 file structure, §7.7.3 page tree):
 *  a PDF split, and the size such a copy would have, known without writing it (`openPdfPageCopier`).
 *  Decides: what a copied page keeps (§7.7.3.3 Table 30: its content, its resources, its boxes and rotation, its
 *  transparency group — the inherited attributes already applied by the reader, the visible box as the new MediaBox);
 *  what it drops (its parent, annotations, structure and thumbnail entries, nothing drawn by its content); every object
 *  reachable from the kept entries copied once, renumbered from 3, and a reference to an object the file does not have
 *  written `null` in place (§7.3.10); strings and streams written as the reader gives them,
 *  so DECRYPTED (the new file has no `/Encrypt`), streams still ENCODED with their own filters.
 *  Bounded by the reader itself: every object comes through `openPdfObjects` (its xref, nesting, length and decryption
 *  bounds), each copied once; nothing here inflates a stream.
 *  NOT here: choosing which pages to copy (the caller), reading what a page draws (`pdf.ts`). */

import { openPdfObjects, type PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfReference, PdfStream, PdfValue } from "./pdf-objects/objects";
import { formatReferenceKey } from "./pdf-objects/objects";

/** The entries of a page dictionary the copy keeps as they are (the boxes and rotation are rewritten from the reader's
 *  inherited values). */
const KEPT_PAGE_ENTRIES = ["Contents", "Group", "UserUnit"] as const;

const encoder = new TextEncoder();
const HEX = "0123456789ABCDEF";

/** §7.3.5: a name byte outside `!`..`~`, a delimiter, or `#`, is written `#xx`. */
const DELIMITERS = new Set("()<>[]{}/%#");
const writeName = (name: string): string => {
  let out = "/";
  for (let index = 0; index < name.length; index++) {
    const code = name.charCodeAt(index) & 0xff;
    const char = String.fromCharCode(code);
    out += code < 0x21 || code > 0x7e || DELIMITERS.has(char) ? `#${HEX[code >> 4]}${HEX[code & 15]}` : char;
  }
  return out;
};

/** §7.3.3: integers as they are; a real in fixed notation (no exponent in PDF), at most ten decimals, trailing zeros
 *  dropped. A value that is not finite cannot be written: 0 (§7.3.3 has no such number). */
const writeNumber = (value: number): string => {
  if (!Number.isFinite(value)) return "0";
  if (Number.isInteger(value)) return String(value);
  const fixed = value.toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
  return fixed === "-0" ? "0" : fixed;
};

/** §7.3.4.3: any string as hexadecimal, whatever its bytes. */
const writeString = (bytes: Uint8Array): string => {
  let out = "<";
  for (const byte of bytes) out += HEX[byte >> 4]! + HEX[byte & 15]!;
  return `${out}>`;
};

class PageCopy {
  private readonly numbers = new Map<string, number>();
  private readonly queue: PdfReference[] = [];
  private nextNumber = 3;

  /** `measuring`: a stream's bytes are never read, only counted from the length the file gives (`sizeOf`). */
  constructor(
    private readonly doc: PdfObjectsDocument,
    private readonly measuring: boolean,
  ) {}

  /** The new object number of a reference, given on first sight; the referenced object is copied later. */
  private numberOf(ref: PdfReference): number {
    const key = formatReferenceKey(ref);
    const known = this.numbers.get(key);
    if (known !== undefined) return known;
    const number = this.nextNumber++;
    this.numbers.set(key, number);
    this.queue.push(ref);
    return number;
  }

  /** A direct value. A stream only exists as an indirect object (§7.3.8), so it is never met here. */
  private value(value: PdfValue): string {
    switch (value.kind) {
      case "null":
        return "null";
      case "bool":
        return value.value ? "true" : "false";
      case "number":
        return writeNumber(value.value);
      case "string":
        return writeString(value.bytes);
      case "name":
        return writeName(value.value);
      case "array":
        return `[${value.items.map((item) => this.value(item)).join(" ")}]`;
      case "dict":
        return this.dictionary(value.entries);
      case "ref":
        // §7.3.10: a reference to an object the file does not have is null. Written so, in place: no object is made for
        // it, and the objects copied stay among those the file has (bounded by the reader's xref bounds).
        return this.doc.resolve(value) === undefined ? "null" : `${this.numberOf(value)} 0 R`;
      case "stream":
        return "null";
    }
  }

  private dictionary(entries: PdfDictionary, skip: ReadonlySet<string> = new Set()): string {
    const parts: string[] = [];
    for (const [key, entry] of entries) if (!skip.has(key)) parts.push(`${writeName(key)} ${this.value(entry)}`);
    return `<<${parts.join(" ")}>>`;
  }

  /** One copied object, numbered: a stream with its bytes as the file holds them, decrypted (its `/Length` written
   *  again, its filters kept), or any other value. As few chunks as can be: one, or three for a stream. Measuring, the
   *  stream's bytes are a count: the length the file holds, which decryption never makes longer. */
  private object(number: number, ref: PdfReference): Chunk[] {
    const value = this.doc.resolve(ref);
    if (value?.kind !== "stream")
      return [encoder.encode(`${number} 0 obj\n${this.value(value ?? { kind: "null" })}\nendobj\n`)];
    const stream: PdfStream = value;
    const data = this.measuring ? stream.length : this.doc.readRawStreamBytes(stream);
    const dictionary = this.dictionary(stream.dictionary, new Set(["Length"]));
    return [
      encoder.encode(`${number} 0 obj\n${dictionary.slice(0, -2)} /Length ${lengthOf(data)}>>\nstream\n`),
      data,
      encoder.encode("\nendstream\nendobj\n"),
    ];
  }

  /** The pages of `pageIndices` (0-based, in this order) as the chunks of a new PDF. */
  write(pageIndices: readonly number[]): Chunk[] {
    const pages = this.doc.readPages();
    const pageNumbers: number[] = [];
    const pageBodies: string[] = [];
    for (const pageIndex of pageIndices) {
      const page = pages[pageIndex];
      if (page === undefined) throw new RangeError(`copyPdfPages: page ${pageIndex} does not exist`);
      const number = this.nextNumber++;
      pageNumbers.push(number);
      const [x0, y0, x1, y1] = page.visibleBox;
      const parts = [
        "/Type /Page",
        "/Parent 2 0 R",
        `/MediaBox [${[x0, y0, x1, y1].map(writeNumber).join(" ")}]`,
        ...(page.rotation === 0 ? [] : [`/Rotate ${page.rotation}`]),
        ...(page.resources === undefined ? [] : [`/Resources ${this.dictionary(page.resources)}`]),
      ];
      for (const key of KEPT_PAGE_ENTRIES) {
        const entry = page.dictionary.get(key);
        if (entry !== undefined) parts.push(`${writeName(key)} ${this.value(entry)}`);
      }
      pageBodies.push(`<<${parts.join(" ")}>>`);
    }

    const chunks: Chunk[] = [encoder.encode("%PDF-1.7\n%âãÏÓ\n")];
    let offset = lengthOf(chunks[0]!);
    const offsets = new Map<number, number>();
    const emit = (number: number, object: readonly Chunk[]): void => {
      offsets.set(number, offset);
      for (const chunk of object) {
        chunks.push(chunk);
        offset += lengthOf(chunk);
      }
    };
    const plain = (number: number, body: string): Uint8Array[] => [
      encoder.encode(`${number} 0 obj\n${body}\nendobj\n`),
    ];
    emit(1, plain(1, "<</Type /Catalog /Pages 2 0 R>>"));
    emit(
      2,
      plain(2, `<</Type /Pages /Kids [${pageNumbers.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageNumbers.length}>>`),
    );
    pageNumbers.forEach((number, index) => emit(number, plain(number, pageBodies[index]!)));
    // Breadth first: each referenced object once, under the number it was given when first met. Read by index, never
    // `shift`: the queue grows while it is read, and `shift` made the copy quadratic (200 000 references: 53 s, 03/12/2026).
    for (let index = 0; index < this.queue.length; index++) {
      const next = this.queue[index]!;
      const number = this.numbers.get(formatReferenceKey(next))!;
      emit(number, this.object(number, next));
    }

    const size = this.nextNumber;
    let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let number = 1; number < size; number++) {
      const at = offsets.get(number);
      xref += at === undefined ? "0000000000 65535 f \n" : `${String(at).padStart(10, "0")} 00000 n \n`;
    }
    chunks.push(encoder.encode(`${xref}trailer\n<</Size ${size} /Root 1 0 R>>\nstartxref\n${offset}\n%%EOF\n`));
    return chunks;
  }
}

/** Some bytes of the new file, or, when measuring, how many there would be. */
type Chunk = Uint8Array | number;
const lengthOf = (chunk: Chunk): number => (typeof chunk === "number" ? chunk : chunk.length);

const joined = (chunks: readonly Chunk[]): Uint8Array => {
  const out = new Uint8Array(chunks.reduce<number>((total, chunk) => total + lengthOf(chunk), 0));
  let at = 0;
  for (const chunk of chunks) {
    if (typeof chunk === "number") throw new Error("copyPdfPages: a measured chunk cannot be written");
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
};

/** The pages of `pageIndices` (0-based, in the order given) of the PDF `bytes`, written as a new PDF of their own,
 *  decrypted. Throws the reader's refusal on a file it refuses, and a `RangeError` for a page that does not exist. */
export const copyPdfPages = (bytes: Uint8Array, pageIndices: readonly number[]): Uint8Array =>
  joined(new PageCopy(openPdfObjects(bytes), false).write(pageIndices));

/** One PDF, for several copies of some of its pages. */
export interface PdfPageCopier {
  /** The length `copy(pageIndices)` would have, without writing it nor reading a stream's bytes: exact for an
   *  unencrypted file, never below it for an encrypted one. Throws as `copy` does on a page that does not exist. */
  sizeOf(pageIndices: readonly number[]): number;
  /** `copyPdfPages(bytes, pageIndices)`. */
  copy(pageIndices: readonly number[]): Uint8Array;
}

/** The PDF `bytes` opened once for measuring copies of its pages. Each `copy` opens the file afresh, so that each one
 *  has the reader's whole byte budget (`MAX_DOCUMENT_BYTES` is cumulative per opened file): copying many batches of one
 *  file must not be refused where copying each alone is not. Measuring reads no stream, so it spends next to nothing. */
export const openPdfPageCopier = (bytes: Uint8Array): PdfPageCopier => {
  const doc = openPdfObjects(bytes);
  return {
    sizeOf: (pageIndices) =>
      new PageCopy(doc, true).write(pageIndices).reduce<number>((total, chunk) => total + lengthOf(chunk), 0),
    copy: (pageIndices) => copyPdfPages(bytes, pageIndices),
  };
};
