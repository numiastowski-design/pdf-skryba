/** THE STRUCTURE TREE of a page (ISO 32000-1 §14.7, §14.8.4.3), read from OUR dictionary: the declared order of
 *  the page's marked contents, and the contents under a `/Note` element (a footnote).
 *  Decides: that the page has a declared order (`declaredOrder`, undefined when there is nothing to walk), and which
 *  content identifiers are notes. An identifier is `p<num>R<gen>_mc<n>`: the page's object, then the `/MCID`.
 *  Two conditions of our reading: without `/ParentTree` (§14.7.4.4) nothing is walked, and neither is a page without
 *  `/StructParents`.
 *  NOT here: the role of an element beyond `Note` (`reading/pdf-reading-order.ts`), the geometry of the notes. */

import type { PdfObjectsDocument, PdfPageEntry } from "./pdf-objects/document";
import { formatReferenceKey, type PdfDictionary, type PdfValue } from "./pdf-objects/objects";

/** The declared order of a page and its notes. */
export interface DeclaredStructure {
  /** The page's content identifiers, in tree order (depth-first walk). */
  readonly declaredOrder: readonly string[];
  /** The content identifiers under a `/Note` element, at any depth. */
  readonly noteIds: ReadonlySet<string>;
}

/** The value of a name; `undefined` for anything else. */
const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

/** The identifier prefix of a page object: `p` then its `formatReferenceKey`. */
const idPrefixOfReference = (reference: { readonly objectNumber: number; readonly generationNumber: number }): string =>
  `p${formatReferenceKey(reference)}`;

/** The page's identifier prefix. */
const pageIdPrefixOf = (page: PdfPageEntry): string => idPrefixOfReference(page.reference);

/** Steps of `/RoleMap` followed at most: a cyclic role map does not loop. */
const ROLE_MAP_MAX_STEPS = 10;

/** Levels of the structure tree walked at most: deeper content is not declared. */
const STRUCTURE_MAX_DEPTH = 64;

/** What the structure declares for this page, or `undefined` when there is nothing to walk: a page without
 *  `/StructParents`, a document with neither `/StructTreeRoot` nor `/ParentTree`. */
export function readDeclaredStructure(doc: PdfObjectsDocument, page: PdfPageEntry): DeclaredStructure | undefined {
  if (page.dictionary.get("StructParents") === undefined) return undefined;
  let byPage = STRUCTURE_BY_DOCUMENT.get(doc);
  if (byPage === undefined) {
    byPage = walkStructureTree(doc);
    STRUCTURE_BY_DOCUMENT.set(doc, byPage);
  }
  if (byPage === null) return undefined;
  return byPage.get(pageIdPrefixOf(page)) ?? NOTHING_DECLARED;
}

/** The structure of every page, walked once per document: walked once PER PAGE, it cost pages × elements visits.
 *  `null`: nothing to walk. A page absent from the map has no content declared. */
const STRUCTURE_BY_DOCUMENT = new WeakMap<PdfObjectsDocument, ReadonlyMap<string, DeclaredStructure> | null>();
const NOTHING_DECLARED: DeclaredStructure = { declaredOrder: [], noteIds: new Set() };

/** The declared order and the notes of every page, by identifier prefix; `null` when there is nothing to walk. */
function walkStructureTree(doc: PdfObjectsDocument): ReadonlyMap<string, DeclaredStructure> | null {
  const catalog = doc.resolveDictionary(doc.readTrailer().get("Root"));
  const root = doc.resolveDictionary(catalog?.get("StructTreeRoot"));
  if (root === undefined || doc.resolveDictionary(root.get("ParentTree")) === undefined) return null;

  const byPage = new Map<string, { declaredOrder: string[]; noteIds: Set<string> }>();
  // An element's role goes through `/RoleMap` (§14.7.3) down to a standard type: `Footnote` becomes `Note`, and a
  // `Note` element is recognised only once translated. Ten steps at most: a cyclic table does not loop.
  const roleMap = doc.resolveDictionary(root.get("RoleMap"));
  const resolveRole = (name: string | undefined): string | undefined => {
    let current = name;
    for (let step = 0; step < ROLE_MAP_MAX_STEPS && current !== undefined; step += 1) {
      const next = readName(doc.resolve(roleMap?.get(current)));
      if (next === undefined || next === current) break;
      current = next;
    }
    return current;
  };
  // An element is visited once: a cyclic structure must not loop forever.
  const seen = new Set<PdfDictionary>();
  // So is every OBJECT reached by reference, array or dictionary: an array that lists the next array twice would double
  // the walk at each level (2^64 at the depth cap) from a few hundred bytes.
  const seenRefs = new Set<string>();

  // A child with no `/Pg` inherits its parent's: the page of a content is that of its nearest `/Pg`.
  const visit = (
    node: PdfValue | undefined,
    inheritedPage: string | undefined,
    inNote: boolean,
    depth: number,
  ): void => {
    if (depth > STRUCTURE_MAX_DEPTH) return;
    if (node?.kind === "ref") {
      const key = formatReferenceKey(node);
      if (seenRefs.has(key)) return;
      seenRefs.add(key);
    }
    const resolved = doc.resolve(node);
    if (resolved === undefined) return;
    if (resolved.kind === "number") {
      if (inheritedPage !== undefined) recordContent(inheritedPage, resolved.value, inNote);
      return;
    }
    if (resolved.kind === "array") {
      for (const item of resolved.items) visit(item, inheritedPage, inNote, depth + 1);
      return;
    }
    const dict = structureDictOf(resolved);
    if (dict === undefined || seen.has(dict)) return;
    seen.add(dict);
    visitElement(dict, inheritedPage, inNote, depth);
  };

  const visitElement = (
    dict: PdfDictionary,
    inheritedPage: string | undefined,
    inNote: boolean,
    depth: number,
  ): void => {
    const type = readName(doc.resolve(dict.get("Type")));
    // A marked-content reference (MCR, §14.7.4.2) carries its identifier and, maybe, its page.
    if (type === "MCR") {
      const pagePrefix = readPageIdPrefix(dict) ?? inheritedPage;
      const mcid = doc.resolve(dict.get("MCID"));
      if (pagePrefix !== undefined && mcid?.kind === "number") recordContent(pagePrefix, mcid.value, inNote);
      return;
    }
    // An object reference (OBJR, §14.7.4.3) is not text content: an annotation. It is not read.
    if (type === "OBJR") return;
    const role = resolveRole(readName(doc.resolve(dict.get("S"))));
    const isInNote = inNote || role === "Note";
    const pagePrefix = readPageIdPrefix(dict) ?? inheritedPage;
    visit(dict.get("K"), pagePrefix, isInNote, depth + 1);
  };

  const recordContent = (pagePrefix: string, mcid: number, inNote: boolean): void => {
    const id = `${pagePrefix}_mc${mcid}`;
    const page = byPage.get(pagePrefix) ?? { declaredOrder: [], noteIds: new Set<string>() };
    byPage.set(pagePrefix, page);
    page.declaredOrder.push(id);
    if (inNote) page.noteIds.add(id);
  };

  visit(root.get("K"), undefined, false, 0);
  return byPage;
}

/** The dictionary of a structure node, or `undefined` when the node is neither a dictionary nor a stream. */
function structureDictOf(value: PdfValue): PdfDictionary | undefined {
  if (value.kind === "dict") return value.entries;
  if (value.kind === "stream") return value.dictionary;
  return undefined;
}

/** The page of an element or a marked-content reference, by its `/Pg`, in the form `pageIdPrefixOf` uses. */
function readPageIdPrefix(dict: PdfDictionary): string | undefined {
  const pageReference = dict.get("Pg");
  if (pageReference?.kind !== "ref") return undefined;
  return idPrefixOfReference(pageReference);
}
