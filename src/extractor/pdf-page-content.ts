/** The content of a page as ONE stream (ISO 32000-1 §7.7.3.3: an array of content streams "shall be treated as a single
 *  stream"). Decides how the streams of `/Contents` are joined (each followed by a line feed) and that the total is bounded.
 *  Also decides that the decoded content of a page and the tokenized operators of a form XObject are read once per
 *  document, whichever reader asks (`pageContentOf`, `parsedFormOf`), kept in the document's one cache (`document-cache.ts`).
 *  NOT here: reading the operators (`pdf-objects/content.ts`), decoding one stream (`pdf-objects/streams.ts`). */

import { resolveDocumentCache } from "./document-cache";
import { HEAP_BYTES_PER_NODE, HEAP_BYTES_PER_OPERATOR, MAX_DECODED_STREAM_BYTES } from "./pdf-objects/bounds";
import { tokenizeContent, type ContentOperator } from "./pdf-objects/content";
import type { PdfObjectsDocument, PdfPageEntry } from "./pdf-objects/document";
import type { PdfStream } from "./pdf-objects/objects";
import { PdfObjectsRefusal } from "./pdf-objects/refusal";

const PAGE = Symbol("page content");
const FORM = Symbol("tokenized form");

/** The operators of a form XObject (§8.10), tokenized ONCE per document, whichever page or reader draws it: a marker drawn
 *  thousands of times would otherwise be tokenized as many times, and again by the font walk. Tokenizing is the heavy part
 *  of drawing a form, not decoding it, and the decoded bytes are not kept once tokenized.
 *  What it costs in the cache is an estimate of what it retains: `HEAP_BYTES_PER_OPERATOR` for each operator and `HEAP_BYTES_PER_NODE`
 *  for each node its operands make (a count of operators alone would price `[0 0 0 …] TJ`, two arrays of a million numbers,
 *  at a few bytes), plus ALL the bytes it was read from, even a view of the file: the tokenizer COPIES every string
 *  operand, so those bytes can be retained up to their length.
 *  🔴 Errs by EXCESS on purpose, twice: the node counter counts an operand twice, and a filtered form's decoded bytes are
 *  counted though not kept. A real form stays far below the cap; it is the hostile form that this overstates. */
export function parsedFormOf(doc: PdfObjectsDocument, form: PdfStream): readonly ContentOperator[] {
  let cost = 0;
  return resolveDocumentCache(doc).getOrCompute<readonly ContentOperator[]>(
    FORM,
    form,
    () => cost,
    () => {
      const bytes = doc.readStreamBytes(form);
      const { ops, nodes } = tokenizeContent(bytes);
      cost = bytes.length + ops.length * HEAP_BYTES_PER_OPERATOR + nodes * HEAP_BYTES_PER_NODE;
      return ops;
    },
  );
}

/** The decoded streams of the page, joined, in one allocation. 🔴 SECURITY BOUND: refused (`content-too-long`) past
 *  `MAX_DECODED_STREAM_BYTES` IN ALL, not per stream: several streams under the ceiling would otherwise each be held
 *  several times over at once. Kept in the document's cache: the operators of a page, then its fonts, then its glyphs each
 *  ask for it, and each decode would inflate the streams again, charged to the document. */
export function pageContentOf(doc: PdfObjectsDocument, page: PdfPageEntry): Uint8Array {
  let cost = 0;
  return resolveDocumentCache(doc).getOrCompute<Uint8Array>(
    PAGE,
    page,
    () => cost,
    () => {
      const bytes = decodedPageContent(doc, page);
      // A page of one stream with no filter, in a file that is not encrypted, is a VIEW of the file: it holds no memory of its own.
      cost = isViewOnFile(doc, soleContentStream(doc, page)) ? 0 : bytes.length;
      return bytes;
    },
  );
}

/** The one stream a page's `/Contents` is made of, or `undefined` when it is several (or none). */
function soleContentStream(doc: PdfObjectsDocument, page: PdfPageEntry): PdfStream | undefined {
  const contents = doc.resolve(page.dictionary.get("Contents"));
  let sole = contents;
  if (contents?.kind === "array") sole = contents.items.length === 1 ? doc.resolve(contents.items[0]) : undefined;
  return sole?.kind === "stream" ? sole : undefined;
}

/** A stream with no filter, in a file that is not encrypted, decodes to a VIEW of the file: it holds no memory of its
 *  own. Every doubt prices in full. */
function isViewOnFile(doc: PdfObjectsDocument, stream: PdfStream | undefined): boolean {
  return stream !== undefined && !doc.readTrailer().has("Encrypt") && stream.dictionary.get("Filter") === undefined;
}

/** The page's content streams decoded and joined, each followed by a line feed; the bound is checked as each is added. */
function decodedPageContent(doc: PdfObjectsDocument, page: PdfPageEntry): Uint8Array {
  const contents = doc.resolve(page.dictionary.get("Contents"));
  if (contents === undefined) return new Uint8Array(0);
  const streams = contents.kind === "array" ? contents.items.map((item) => doc.resolve(item)) : [contents];
  const parts: Uint8Array[] = [];
  let total = 0;
  for (const stream of streams) {
    if (stream?.kind !== "stream") continue;
    const bytes = doc.readStreamBytes(stream);
    total += bytes.length + 1;
    if (total > MAX_DECODED_STREAM_BYTES) throw new PdfObjectsRefusal("content-too-long");
    parts.push(bytes);
  }
  // The usual page has ONE stream: nothing to join, no second copy (a page near the ceiling would peak at twice its size).
  // The tokenizer already reads a form's stream, which has no line feed after it, to its end.
  if (parts.length === 1) return parts[0]!;
  return joinWithLineFeeds(parts, total);
}

/** The parts copied into one array of `total` bytes, each followed by a line feed. */
function joinWithLineFeeds(parts: readonly Uint8Array[], total: number): Uint8Array {
  const joined = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    joined[at + part.length] = 0x0a;
    at += part.length + 1;
  }
  return joined;
}
