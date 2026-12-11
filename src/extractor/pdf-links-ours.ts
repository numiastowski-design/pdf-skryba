/** The LINKS of a page (`/Link` annotations, ISO 32000-1 §12.5.6.5, with a URI action, §12.6.4.7), read by OUR reader,
 *  in the form the caller keeps (`readPageLinkAnnotations`). Decides: which link annotations are visible, and which URI
 *  target they carry, by the rules of the reference reader this one replaced, kept for identical output:
 *  - a target `www.x.y` gets `http://`, then goes through WHATWG parsing (`URL`); it is kept only if its protocol is
 *    http, https, ftp, mailto or tel;
 *  - an action with a `/NewWindow` entry is dropped.
 *  NOT here: the final filter of publishable targets (`links/link-schemes.ts#PUBLISHED_LINK_SCHEME_PATTERN`), the binding to words
 *  (`pdf-links.ts`). */

import type { PdfObjectsDocument, PdfPageEntry } from "./pdf-objects/document";
import type { PdfDictionary, PdfValue } from "./pdf-objects/objects";
import { readOptionalPart } from "./pdf-objects/refusal";
import type { PdfLinkAnnotation } from "./pdf-source";

const nameOf = (value: PdfValue | undefined): string | undefined => (value?.kind === "name" ? value.value : undefined);

/** §12.5.3, Table 165: the annotation flags that make it invisible on screen (`Invisible`, `Hidden`, `NoView`). */
const FLAG_INVISIBLE = 1;
const FLAG_HIDDEN = 2;
const FLAG_NO_VIEW = 32;

/** The protocols accepted from a target. */
const ACCEPTED_PROTOCOLS = new Set(["http:", "https:", "ftp:", "mailto:", "tel:"]);

/** Each character taken for a BYTE, and the sequence read as UTF-8. A string that is not valid UTF-8, or that carries a
 *  character beyond the byte range, stays as it is. */
function reinterpretAsUtf8(text: string): string {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code > 0xff) return text;
    bytes[i] = code;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return text;
  }
}

/** The target of a URI action: `www.` prefix completed, UTF-8 conversion, then absolute parsing and protocol. ORDER
 *  MATTERS: `www.` is completed on the original string, then the string is converted. */
export function resolveAbsoluteTarget(raw: string): string | undefined {
  if (raw.length === 0) return undefined;
  let text = raw;
  if (text.startsWith("www.") && (text.match(/\./g)?.length ?? 0) >= 2) text = `http://${text}`;
  text = reinterpretAsUtf8(text);
  try {
    const url = new URL(text);
    return ACCEPTED_PROTOCOLS.has(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** The rectangle of an annotation (`/Rect`, §12.5.2): four finite numbers, normalised to lower-left then upper-right
 *  corner (§7.9.5: a reader normalises a rectangle given by any two opposite corners). */
function readRect(doc: PdfObjectsDocument, annotation: PdfDictionary): [number, number, number, number] | undefined {
  const rect = doc.resolve(annotation.get("Rect"));
  if (rect?.kind !== "array" || rect.items.length !== 4) return undefined;
  const values = rect.items.map((item) => {
    const value = doc.resolve(item);
    return value?.kind === "number" && Number.isFinite(value.value) ? value.value : Number.NaN;
  });
  if (!values.every((value) => Number.isFinite(value))) return undefined;
  const [x0, y0, x1, y1] = values as [number, number, number, number];
  return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
}

/** Is an annotation visible on screen? Decided by the `/F` flags (§12.5.3). `/QuadPoints` (§12.5.6.5) does not decide
 *  it here. */
function isVisible(doc: PdfObjectsDocument, annotation: PdfDictionary): boolean {
  const flags = doc.resolve(annotation.get("F"));
  const flagBits = flags?.kind === "number" ? flags.value : 0;
  return (flagBits & (FLAG_INVISIBLE | FLAG_HIDDEN | FLAG_NO_VIEW)) === 0;
}

/** One annotation as a link, or `undefined` when it is not a visible link to an absolute URI. */
function readLinkAnnotation(doc: PdfObjectsDocument, item: PdfValue): PdfLinkAnnotation | undefined {
  const annotation = doc.resolveDictionary(item);
  if (annotation === undefined || nameOf(doc.resolve(annotation.get("Subtype"))) !== "Link") return undefined;
  if (!isVisible(doc, annotation)) return undefined;
  const action = doc.resolveDictionary(annotation.get("A"));
  if (action === undefined || nameOf(doc.resolve(action.get("S"))) !== "URI") return undefined;
  // An action with `/NewWindow` is dropped: a target that opens in another window is not a link here.
  if (doc.resolve(action.get("NewWindow")) !== undefined) return undefined;
  const uri = doc.resolve(action.get("URI"));
  if (uri?.kind !== "string") return undefined;
  // A URI target is a SEQUENCE OF BYTES (§12.6.4.7: an ASCII string), not a text string: we do NOT apply
  // PDFDocEncoding decoding to it (which would turn 0xA0 into a euro). The bytes are taken as they are, then re-read as
  // UTF-8.
  const url = resolveAbsoluteTarget(Buffer.from(uri.bytes).toString("latin1"));
  const rect = readRect(doc, annotation);
  if (url === undefined || rect === undefined) return undefined;
  return { url, rect };
}

/** The links of a page, in the caller's format: an absolute URI target and its rectangle.
 *  §12.5.6.5: a link carries no text. An annotation we cannot read is absent, the others are kept, and the read goes
 *  on; an `/Annots` array we cannot read gives no link on the page. */
export function readPageLinkAnnotations(doc: PdfObjectsDocument, page: PdfPageEntry): PdfLinkAnnotation[] {
  const links: PdfLinkAnnotation[] = [];
  const annotations = readOptionalPart(() => doc.resolve(page.dictionary.get("Annots")));
  if (annotations?.kind !== "array") return links;
  for (const item of annotations.items) {
    const link = readOptionalPart(() => readLinkAnnotation(doc, item));
    if (link !== undefined) links.push(link);
  }
  return links;
}
