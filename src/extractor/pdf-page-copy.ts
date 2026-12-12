/** Some pages of a PDF written as a new, small PDF of their own (ISO 32000-1 §7.5 file structure, §7.7.3 page tree):
 *  a PDF split, and the exact size such a copy would have, its pieces counted as they are made (`openPdfPageCopier`).
 *  Decides: what a copied page keeps (§7.7.3.3 Table 30: its content, its resources, its boxes and rotation, its
 *  transparency group — the inherited attributes already applied by the reader, the visible box as the new MediaBox);
 *  what it drops (its parent, annotations, structure and thumbnail entries, nothing drawn by its content); every object
 *  reachable from the kept entries copied once, renumbered from 3, and a reference to an object the file does not have
 *  written `null` in place (§7.3.10); strings and streams written as the reader gives them,
 *  so DECRYPTED (the new file has no `/Encrypt`), streams still ENCODED with their own filters.
 *  Bounded by the reader itself: every object comes through `openPdfObjects` (its xref, nesting, length and decryption
 *  bounds), each copied once; nothing here inflates a stream.
 *  `withoutPictures`: every image XObject (§8.9.5, `/Subtype /Image`) is written as a 1×1 stencil mask whose one sample
 *  paints nothing (§8.9.6.2: with the default `/Decode [0 1]`, a sample 1 leaves the page as it is): the page keeps its text
 *  and its drawing, and the text a picture holds is gone. For a reader that must tell the text of a page from the text of
 *  its pictures. Limits, written: an inline image (§8.9.7, `BI`…`EI` inside a content stream) is kept, and so is a logo
 *  drawn with paths.
 *  NOT here: choosing which pages to copy (the caller), reading what a page draws (`pdf.ts`). */

import { openPdfObjects, type PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfReference, PdfStream, PdfValue } from "./pdf-objects/objects";

/** The entries of a page dictionary the copy keeps as they are (the boxes and rotation are rewritten from the reader's
 *  inherited values). */
const KEPT_PAGE_ENTRIES = ["Contents", "Group", "UserUnit"] as const;

const encoder = new TextEncoder();
/** One sample at 1, padded to a byte: a stencil mask that paints nothing. */
const EMPTY_MASK = new Uint8Array([0x80]);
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
  /** New object numbers by SOURCE object number: the reader resolves a reference by its object number alone (the
   *  generation is not read), so `7 0 R` and `7 9 R` are one object, copied once (counter-review of 03/12/2026: keyed
   *  by generation too, a hostile file made one object copied ten thousand times). */
  private readonly numbers = new Map<number, number>();
  private readonly queue: PdfReference[] = [];
  private nextNumber = 3;

  constructor(
    private readonly doc: PdfObjectsDocument,
    private readonly withoutPictures = false,
  ) {}

  /** The new object number of a reference, given on first sight; the referenced object is copied later. */
  private numberOf(ref: PdfReference): number {
    const known = this.numbers.get(ref.objectNumber);
    if (known !== undefined) return known;
    const number = this.nextNumber++;
    this.numbers.set(ref.objectNumber, number);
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
   *  again, its filters kept), or any other value. As few chunks as can be: one, or three for a stream. */
  private object(number: number, ref: PdfReference): Uint8Array[] {
    const value = this.doc.resolve(ref);
    if (value?.kind !== "stream")
      return [encoder.encode(`${number} 0 obj\n${this.value(value ?? { kind: "null" })}\nendobj\n`)];
    const stream: PdfStream = value;
    const subtype = stream.dictionary.get("Subtype");
    if (this.withoutPictures && subtype?.kind === "name" && subtype.value === "Image")
      return [
        encoder.encode(
          `${number} 0 obj\n<</Type /XObject /Subtype /Image /Width 1 /Height 1 /ImageMask true /BitsPerComponent 1 /Decode [0 1] /Length 1>>\nstream\n`,
        ),
        EMPTY_MASK,
        encoder.encode("\nendstream\nendobj\n"),
      ];
    const data = this.doc.readRawStreamBytes(stream);
    const dictionary = this.dictionary(stream.dictionary, new Set(["Length"]));
    return [
      encoder.encode(`${number} 0 obj\n${dictionary.slice(0, -2)} /Length ${data.length}>>\nstream\n`),
      data,
      encoder.encode("\nendstream\nendobj\n"),
    ];
  }

  /** The pages of `pageIndices` (0-based, in this order) as a new PDF, its chunks handed to `sink` one by one as they are
   *  made, and its length returned. A sink that keeps nothing measures without holding any stream's bytes (second
   *  counter-review of 03/12/2026: measuring kept every decrypted stream until the sum, up to the reader's whole budget). */
  write(pageIndices: readonly number[], sink: (chunk: Uint8Array) => void): number {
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

    const header = encoder.encode("%PDF-1.7\n%âãÏÓ\n");
    sink(header);
    let offset = header.length;
    const offsets = new Map<number, number>();
    const emit = (number: number, object: readonly Uint8Array[]): void => {
      offsets.set(number, offset);
      for (const chunk of object) {
        sink(chunk);
        offset += chunk.length;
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
      const number = this.numbers.get(next.objectNumber)!;
      emit(number, this.object(number, next));
    }

    const size = this.nextNumber;
    let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let number = 1; number < size; number++) {
      const at = offsets.get(number);
      xref += at === undefined ? "0000000000 65535 f \n" : `${String(at).padStart(10, "0")} 00000 n \n`;
    }
    const trailer = encoder.encode(`${xref}trailer\n<</Size ${size} /Root 1 0 R>>\nstartxref\n${offset}\n%%EOF\n`);
    sink(trailer);
    return offset + trailer.length;
  }
}

const joined = (chunks: readonly Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
};

/** The pages of `pageIndices` (0-based, in the order given) of the PDF `bytes`, written as a new PDF of their own,
 *  decrypted. Throws the reader's refusal on a file it refuses, and a `RangeError` for a page that does not exist.
 *  `withoutPictures`: every image left blank (see the head of this file). */
export const copyPdfPages = (
  bytes: Uint8Array,
  pageIndices: readonly number[],
  options: { withoutPictures?: boolean } = {},
): Uint8Array => {
  const chunks: Uint8Array[] = [];
  new PageCopy(openPdfObjects(bytes), options.withoutPictures === true).write(pageIndices, (chunk) =>
    chunks.push(chunk),
  );
  return joined(chunks);
};

/** Copies of some pages of one PDF, and their sizes. */
export interface PdfPageCopier {
  /** The exact length `copy(pageIndices)` would have: the copy's own work (same reads, same refusals, the reader's whole
   *  byte budget), each piece counted as it is made and dropped. Throws as `copy` does. */
  sizeOf(pageIndices: readonly number[]): number;
  /** `copyPdfPages(bytes, pageIndices)`. */
  copy(pageIndices: readonly number[]): Uint8Array;
}

/** Copies and sizes of the pages of the PDF `bytes`. Every call opens the file afresh, so each has the reader's whole
 *  byte budget (`MAX_DOCUMENT_BYTES` is cumulative per opened file) and no parsed document is kept between calls: a
 *  size measured refuses wherever its copy would (counter-review of 03/12/2026: measuring read no stream and charged
 *  nothing, so a batch could pass the measure and be refused only when copied). */
export const openPdfPageCopier = (bytes: Uint8Array): PdfPageCopier => ({
  sizeOf: (pageIndices) => new PageCopy(openPdfObjects(bytes)).write(pageIndices, () => undefined),
  copy: (pageIndices) => copyPdfPages(bytes, pageIndices),
});
