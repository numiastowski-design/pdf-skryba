/** The document's FACTS (producer, version, attachments, signatures…), read from OUR dictionary.
 *  Decides: the values the facts card shows, and nothing else (no title, author, date).
 *  Source: ISO 32000-1 §7.5.5 (trailer), §14.3.3 (document information dictionary), §7.7.2 (catalog, /Version),
 *  §7.11.4 (embedded files tree), §12.7.2 (/AcroForm form), §12.8 (signatures). Strings go through
 *  `./pdf-text-string.ts`.
 *  NOT here: the display (`pdf-facts.ts`), the reading of the pages. */

import type { PdfObjectsDocument } from "./pdf-objects/document";
import { formatReferenceKey, type PdfDictionary, type PdfValue } from "./pdf-objects/objects";
import { decodePdfTextString } from "./pdf-text-string";

/** What the facts card shows, and what we read. Each field is absent when our reading says nothing about it. */
export interface DeclaredDocumentInfo {
  producer?: string;
  creator?: string;
  pdfVersion?: string;
  isLinearized?: true;
  hasForm?: true;
  attachedFiles?: number;
  signatures?: number;
}

/** The value of a name; `undefined` for anything else. */
const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

/** A text string of a dictionary, decoded, or nothing. */
function readTextString(doc: PdfObjectsDocument, dict: PdfDictionary | undefined, key: string): string | undefined {
  const value = doc.resolve(dict?.get(key));
  return value?.kind === "string" ? decodePdfTextString(value.bytes) : undefined;
}

/** The format version: the catalog's `/Version` when it has one (§7.7.2), otherwise the header `%PDF-x.y` (§7.5.2).
 *  No comparison: the catalog wins, even if older than the header. */
function readFormatVersion(
  doc: PdfObjectsDocument,
  catalog: PdfDictionary | undefined,
  bytes: Uint8Array,
): string | undefined {
  const declared = readName(doc.resolve(catalog?.get("Version")));
  if (declared !== undefined && declared.length > 0) return declared;
  const head = Buffer.from(bytes.subarray(0, 1024)).toString("latin1");
  const match = /%PDF-(\d\.\d)/.exec(head);
  return match === null ? undefined : match[1];
}

/** Is the file linearized? TWO things are needed (Annex F.2.2): a leading `/Linearized` object, and its `/L` equal to
 *  the real size of the file. An `/L` that no longer matches means the file was modified after linearization
 *  (incremental update): the linearization is then no longer valid. */
function isLinearized(bytes: Uint8Array): boolean {
  const head = Buffer.from(bytes.subarray(0, 2048)).toString("latin1");
  const start = head.indexOf("/Linearized");
  if (start < 0) return false;
  // The dictionary's keys are not in a fixed order (/L may follow /H): we read /L in the same object.
  const end = head.indexOf("endobj", start);
  const match = /\/L\s+(\d+)/.exec(end < 0 ? head.slice(start) : head.slice(start, end));
  return match !== null && Number(match[1]) === bytes.length;
}

/** Levels of the field tree (`/Kids`, `/Parent`) and of the attachment name tree that are walked. Starting value to calibrate: real
 *  forms and name trees nest a handful of levels.
 *  🔴 WHY every walk is bounded: a chain of thousands of `/Kids` overflows the stack with a bare `RangeError`, which is not a
 *  refusal. Past the bound, the walk stops: what lies deeper is not counted. */
const MAX_FORM_TREE_DEPTH = 10;

/** The field type `/FT` of a form field, inherited from its parents (§12.7.3.1). Ten levels at most. */
function readFieldType(doc: PdfObjectsDocument, field: PdfDictionary): string | undefined {
  let node: PdfDictionary | undefined = field;
  for (let depth = 0; node !== undefined && depth < MAX_FORM_TREE_DEPTH; depth += 1) {
    const type = readName(doc.resolve(node.get("FT")));
    if (type !== undefined) return type;
    node = doc.resolveDictionary(node.get("Parent"));
  }
  return undefined;
}

/** Is every field an INVISIBLE signature (rectangle all zero)? The fields that have children are examined in turn, ten
 *  levels at most. */
function hasOnlyInvisibleSignatures(
  doc: PdfObjectsDocument,
  fields: PdfValue | undefined,
  depth = 0,
  seen = new Set<string>(),
): boolean {
  const list = doc.resolve(fields);
  if (list?.kind !== "array") return false;
  return list.items.every((item) => {
    // A field reached twice was judged the first time: a `false` would already have ended the `every`. Without this, nine
    // levels that each list the next one five times make 5^9 visits.
    if (isSeenBefore(item, seen)) return true;
    const field = doc.resolveDictionary(item);
    if (field === undefined) return false;
    if (field.has("Kids"))
      return depth < MAX_FORM_TREE_DEPTH && hasOnlyInvisibleSignatures(doc, field.get("Kids"), depth + 1, seen);
    const isInvisible = hasZeroRectangle(doc, field);
    return readFieldType(doc, field) === "Sig" && isInvisible;
  });
}

/** Was this field reached before by the same reference? A reference met for the first time is remembered. */
function isSeenBefore(item: PdfValue, seen: Set<string>): boolean {
  if (item.kind !== "ref") return false;
  const key = formatReferenceKey(item);
  if (seen.has(key)) return true;
  seen.add(key);
  return false;
}

/** Is the field's `/Rect` all zero: an invisible widget? */
function hasZeroRectangle(doc: PdfObjectsDocument, field: PdfDictionary): boolean {
  const rect = doc.resolve(field.get("Rect"));
  return (
    rect?.kind === "array" &&
    rect.items.every(
      (coordinate) =>
        doc.resolve(coordinate)?.kind === "number" && (doc.resolve(coordinate) as { value: number }).value === 0,
    )
  );
}

/** Is there a form: fields, and not only invisible signatures (`/SigFlags` bit 1, §12.7.2 Table 219)? */
function hasAcroForm(doc: PdfObjectsDocument, acroForm: PdfDictionary | undefined): boolean {
  if (acroForm === undefined || acroForm.size === 0) return false;
  const fields = doc.resolve(acroForm.get("Fields"));
  const hasFields = fields?.kind === "array" && fields.items.length > 0;
  if (!hasFields) return false;
  const sigFlags = doc.resolve(acroForm.get("SigFlags"));
  const hasSignatures = sigFlags?.kind === "number" && (sigFlags.value & 1) !== 0;
  return !(hasSignatures && hasOnlyInvisibleSignatures(doc, acroForm.get("Fields")));
}

/** The fields of a form, recursively (§12.7.3.1: /Kids). Each field visited once. */
function collectFields(doc: PdfObjectsDocument, acroForm: PdfDictionary | undefined): PdfDictionary[] {
  const fields: PdfDictionary[] = [];
  const seen = new Set<PdfDictionary>();
  const visit = (list: PdfValue | undefined, depth: number): void => {
    const resolved = doc.resolve(list);
    if (resolved?.kind !== "array") return;
    for (const item of resolved.items) {
      const field = doc.resolveDictionary(item);
      if (field === undefined || seen.has(field)) continue;
      seen.add(field);
      fields.push(field);
      if (depth < MAX_FORM_TREE_DEPTH) visit(field.get("Kids"), depth + 1);
    }
  };
  visit(acroForm?.get("Fields"), 0);
  return fields;
}

/** The signatures: `/FT /Sig` fields that carry a `/V` dictionary (§12.8). An empty field is not signed. */
function countSignatures(doc: PdfObjectsDocument, acroForm: PdfDictionary | undefined): number {
  return collectFields(doc, acroForm).filter(
    (field) => readName(doc.resolve(field.get("FT"))) === "Sig" && doc.resolveDictionary(field.get("V")) !== undefined,
  ).length;
}

/** The attachments: leaves of the /Names /EmbeddedFiles tree (§7.9.6 name trees, §7.11.4), name + specification pairs. */
function countAttachments(doc: PdfObjectsDocument, names: PdfDictionary | undefined): number {
  const tree = doc.resolveDictionary(names?.get("EmbeddedFiles"));
  if (tree === undefined) return 0;
  let count = 0;
  const seen = new Set<PdfDictionary>();
  const visit = (node: PdfDictionary | undefined, depth: number): void => {
    if (node === undefined || seen.has(node)) return;
    seen.add(node);
    const leaves = doc.resolve(node.get("Names"));
    if (leaves?.kind === "array") count += Math.floor(leaves.items.length / 2);
    const kids = doc.resolve(node.get("Kids"));
    if (kids?.kind === "array" && depth < MAX_FORM_TREE_DEPTH)
      for (const kid of kids.items) visit(doc.resolveDictionary(kid), depth + 1);
  };
  visit(tree, 0);
  return count;
}

/** The document's facts, as the facts card shows them. */
export function readDocumentInfo(doc: PdfObjectsDocument, bytes?: Uint8Array): DeclaredDocumentInfo {
  const info = doc.resolveDictionary(doc.readTrailer().get("Info"));
  const catalog = doc.resolveDictionary(doc.readTrailer().get("Root"));
  const acroForm = doc.resolveDictionary(catalog?.get("AcroForm"));
  const names = doc.resolveDictionary(catalog?.get("Names"));
  const facts: DeclaredDocumentInfo = {};
  const producer = readTextString(doc, info, "Producer");
  const creator = readTextString(doc, info, "Creator");
  if (producer !== undefined) facts.producer = producer;
  if (creator !== undefined) facts.creator = creator;
  if (bytes !== undefined) {
    const version = readFormatVersion(doc, catalog, bytes);
    if (version !== undefined) facts.pdfVersion = version;
    if (isLinearized(bytes)) facts.isLinearized = true;
  }
  if (hasAcroForm(doc, acroForm)) facts.hasForm = true;
  const attachmentCount = countAttachments(doc, names);
  if (attachmentCount > 0) facts.attachedFiles = attachmentCount;
  const signatureCount = countSignatures(doc, acroForm);
  if (signatureCount > 0) facts.signatures = signatureCount;
  return facts;
}
