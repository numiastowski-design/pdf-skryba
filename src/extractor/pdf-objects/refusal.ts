/** The one failure the PDF object reader throws: a closed reason, and at most two technical positions — the
 *  number of the object being read, and the offset the refusal happened at when the caller knows it.
 *  Decides: the message is composed here from the REASON ALONE; no input byte, name or string reaches a message
 *  or a field, and neither position reaches the message.
 *  NOT here: the places that refuse (every module of this folder), the user-facing wording (mapped by callers). */

import { ReaderError } from "doc-ir";

export type PdfObjectsRefusalReason =
  | "syntax"
  | "truncated"
  | "nesting-too-deep"
  | "token-too-long"
  | "string-too-long"
  | "stream-length"
  | "stream-end"
  // A decoded stream past `MAX_DECODED_STREAM_BYTES`: a bound, told apart from a damaged stream.
  | "stream-too-large"
  | "length-unresolved"
  // The cross-reference section (§7.5.4-7.5.6).
  | "startxref-missing"
  | "xref-offset"
  | "xref-syntax"
  | "xref-chain"
  | "xref-too-large"
  // Stream decoding, cross-reference streams and object streams (§7.4, §7.5.7-7.5.8).
  | "filter-unsupported"
  | "predictor"
  | "stream-decode"
  | "object-stream"
  | "xref-stream"
  // The document and its page tree (§7.3.10, §7.7.2-7.7.3).
  | "xref-stale"
  | "ref-hops"
  | "page-tree"
  | "page-box"
  // Content streams (§7.8.2, §8.9.7).
  | "content-syntax"
  | "content-operands"
  | "content-too-long"
  | "inline-image"
  // Encryption (§7.6).
  | "encrypted"
  // An object the `/Encrypt` dictionary names, read while the decryptor is being built (`document.ts#memoizeDecryptor`):
  // a file shaped to be read unencrypted, not one that wants a password.
  | "encrypt-reentrant"
  // The `/ToUnicode` CMap (§9.10.3).
  | "to-unicode"
  // What a hostile file makes us work on.
  | "value-too-large"
  | "document-too-large"
  // The glyph layer (`extractor/pdf-glyph-source.ts`).
  | "forms-too-many"
  | "font-tables-too-many"
  | "page-missing";

export class PdfObjectsRefusal extends ReaderError {
  constructor(
    readonly reason: PdfObjectsRefusalReason,
    readonly objectNumber?: number,
    /** Where in the bytes being read the refusal happened, when the caller knows it. A technical position, like
     *  an object number: it never reaches the message, and it lets a development tool say where to look instead
     *  of bisecting a stream by hand. */
    readonly offset?: number,
  ) {
    super(
      "EXTRACT_FAILED",
      objectNumber === undefined ? `pdf-objects: ${reason}` : `pdf-objects: ${reason} (object ${objectNumber})`,
    );
    this.name = "PdfObjectsRefusal";
  }
}

/** The bounds of the object reader: a refusal for one of them is a `limit` that bit — a file REFUSED FOR SECURITY,
 *  never published, attached or retried — and any other refusal a damaged file.
 *  A `Record` so a reason added to `PdfObjectsRefusalReason` does not compile until it is classified here. */
export const IS_BOUND_REFUSAL: Record<PdfObjectsRefusalReason, boolean> = {
  syntax: false,
  truncated: false,
  "nesting-too-deep": true,
  "token-too-long": true,
  "string-too-long": true,
  "stream-length": false,
  "stream-end": false,
  "stream-too-large": true,
  "length-unresolved": false,
  "startxref-missing": false,
  "xref-offset": false,
  "xref-syntax": false,
  "xref-chain": false,
  "xref-too-large": true,
  "filter-unsupported": false,
  predictor: false,
  "stream-decode": false,
  "object-stream": false,
  "xref-stream": false,
  "xref-stale": false,
  "ref-hops": true,
  "page-tree": false,
  "page-box": false,
  "content-syntax": false,
  "content-operands": false,
  "content-too-long": true,
  "inline-image": false,
  encrypted: false,
  "encrypt-reentrant": true,
  "to-unicode": false,
  "value-too-large": true,
  "document-too-large": true,
  "forms-too-many": true,
  "font-tables-too-many": true,
  "page-missing": false,
};

/** A refusal for security: a bound of the object reader that bit, or a `FILE_UNSAFE`. Never absorbed by a part: a
 *  trapped file is refused as a whole. */
export function isSecurityRefusal(error: unknown): boolean {
  if (error instanceof PdfObjectsRefusal) return IS_BOUND_REFUSAL[error.reason];
  return error instanceof ReaderError && error.code === "FILE_UNSAFE";
}

/** For a catch that leaves one picture unread: a refusal for security goes on up, and refuses the document. */
export function rethrowSecurityRefusal(error: unknown): void {
  if (isSecurityRefusal(error)) throw error;
}

/** The PARSER bounds, tripped while one object's own syntax is read: a token, a string, a nesting, a value too large.
 *  NOT the decoding bounds (`stream-too-large`: a picture that inflates past the ceiling still refuses the document,
 *  decision of 25/10/2026), nor a chain of references, nor the document's cumulative budget, nor the bounds of a page
 *  or of the whole file. */
const PARSER_BOUNDS: ReadonlySet<PdfObjectsRefusalReason> = new Set<PdfObjectsRefusalReason>([
  "nesting-too-deep",
  "token-too-long",
  "string-too-long",
  "value-too-large",
]);

/** Whether a refusal is a parser bound (`PARSER_BOUNDS`). */
const isParserBound = (error: PdfObjectsRefusal): boolean => PARSER_BOUNDS.has(error.reason);

/** ONE IMAGE read alone, from the object the caller names as one — the read of that object itself included, so a
 *  caller may wrap it before its `/Subtype` is read (the reader of the published bytes does) — then its decode
 *  parameters, colour space, mask, any object it names: any refusal of ours gives `undefined`, so that image is skipped
 *  and counted as not read (`pdf-image-unread`), and the read goes on, a parser bound (`PARSER_BOUNDS`) included. A
 *  bound in the object itself, before its kind is known, is also covered where a `Do` reaches it (`readResourcePart`).
 *  🔴 DECISION OF THE OWNER, 29/11/2026: a single image that trips a parser bound (a 200-digit number) no longer refuses
 *  the whole document for security; only that image is skipped, and the page says so. The bound still stops the reading
 *  at once: only its consequence changes. A bound tripped outside an image (page content, fonts, cross-reference,
 *  structure) still refuses the document; so do a decoding bound and the document's budget.
 *  🔴 LIMIT, decided by the owner 29/11/2026: an INLINE image (`BI … ID … EI`) whose header trips a bound still refuses
 *  the document. It is never published nor counted (`BI` maps to no operator), and skipping a header that did not
 *  parse means finding its `EI` by scanning binary data, where a stray ` EI ` would turn pixels into words: zero
 *  invented words wins. */
export function readImagePart<T>(read: () => T): T | undefined {
  return readAbsorbingParserBounds(read);
}

/** The object an XObject entry names, read where a `Do` reaches it as a page resource, BEFORE its `/Subtype` is known:
 *  a refusal of ours, a parser bound (`PARSER_BOUNDS`) included, gives `undefined`, and the caller counts it as an
 *  unread part (`pdf-part-unread`); the rest of the page and of the document is published.
 *  🔴 DECISION OF THE OWNER, 29/11/2026: such an object may be an image or a form carrying text — its kind is in the bytes
 *  that did not parse (decision of 24/11/2026) — and either way it is skipped as an unread part instead of refusing the
 *  document. Outside that (page content, fonts, cross-reference, structure tree, catalog) a bound still refuses. */
export function readResourcePart<T>(read: () => T): T | undefined {
  return readAbsorbingParserBounds(read);
}

/** `read`, a refusal of ours giving `undefined` when it is not for security or is a parser bound. */
function readAbsorbingParserBounds<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    if (error instanceof PdfObjectsRefusal && (!isSecurityRefusal(error) || isParserBound(error))) return undefined;
    throw error;
  }
}

/** A part of the document that carries no text — the `/Info` dictionary, an outline item, an image XObject, a link
 *  annotation — read ALONE: a refusal of ours that says the part is UNREADABLE (syntax, truncated, stream-decode...)
 *  gives `undefined`, so that part is absent and the read goes on. A refusal for security (`isSecurityRefusal`) and
 *  any other error still propagate.
 *  NOT a repair: the cross-reference table and the page tree stay strict, and an object that carries text (page
 *  content, fonts, `/ToUnicode`) still refuses the document. */
export function readOptionalPart<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    if (error instanceof PdfObjectsRefusal && !isSecurityRefusal(error)) return undefined;
    throw error;
  }
}
