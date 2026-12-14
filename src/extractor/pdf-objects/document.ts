/** The document the object reader gives: every object reachable through the cross-reference section (compressed
 *  and encrypted ones included), and the page tree (ISO 32000-1 §7.3.10 indirect objects, §7.5.7 object streams,
 *  §7.6 encryption, §7.7.2 catalog, §7.7.3 page tree and the inheritable attributes of Table 30).
 *  Decides: that the object FOUND at an offset must carry the NUMBER the table promised — this is how a stale table
 *  shows itself (`xref-stale`), a check a byte scan never makes; how far a chain of references may be followed; that an
 *  object is read once and kept; which node of the page tree is a leaf (its `/Type`, or the absence of `/Kids` when the
 *  file does not say); what a page MEASURES — the CropBox clipped to the MediaBox, corners normalised; and that a
 *  document we cannot decrypt is REFUSED rather than half-read.
 *  Two deliberate choices on what the standard leaves to the reader: a page with no MediaBox is REFUSED (`page-box`)
 *  rather than given an invented size, and a `/Rotate` that is not a multiple of 90 reads as 0.
 *  NOT here: the cross-reference section itself (`xref.ts`), decoding (`streams.ts`), the lexer (`parse.ts`), the
 *  standard security handler (`extractor/pdf-decrypt.ts`), content streams and fonts. */

import { evaluateStandardSecurity, type StandardSecurity } from "../pdf-decrypt";
import {
  HEAP_BYTES_PER_NODE,
  MAX_DOCUMENT_BYTES,
  MAX_OBJECT_STREAM_CACHE,
  MAX_PAGE_TREE_DEPTH,
  MAX_PAGES,
  MAX_REFERENCE_HOPS,
} from "./bounds";
import type { PdfDictionary, PdfReference, PdfStream, PdfValue } from "./objects";
import { parseIndirectObject } from "./parse";
import { PdfObjectsRefusal } from "./refusal";
import {
  decodeStream,
  decodeToImageFilter,
  IMAGE_FILTERS,
  readObjectStream,
  type ObjectStreamMembers,
} from "./streams";
import { readXref, type Xref, type XrefEntry } from "./xref";

/** One page of the tree, with what it inherited already applied. */
export interface PdfPageEntry {
  readonly reference: PdfReference;
  readonly dictionary: PdfDictionary;
  /** `[x0, y0, x1, y1]`: the CropBox clipped to the MediaBox, corners normalised. */
  readonly visibleBox: readonly [number, number, number, number];
  /** A quarter turn in [0, 360); 0 when the file's value is not a multiple of 90. */
  readonly rotation: number;
  readonly resources: PdfDictionary | undefined;
}

export interface PdfObjectsDocument {
  /** The merged trailer of the chain (§7.5.6). */
  readTrailer(): PdfDictionary;
  /** Follows references until a direct value; a direct value is returned as it is. */
  resolve(value: PdfValue | undefined): PdfValue | undefined;
  /** The dictionary of a dictionary or of a stream, references followed; `undefined` for anything else. */
  resolveDictionary(value: PdfValue | undefined): PdfDictionary | undefined;
  /** The decoded bytes of a stream, decrypted first when the document is encrypted (`streams.ts`). */
  readStreamBytes(stream: PdfStream): Uint8Array;
  /** The stream's bytes as the file holds them, decrypted when the document is encrypted, and NOT decoded: for a stream
   *  whose filter is an image format we decode ourselves (a JPEG, a CCITT picture). Refused when encrypted and its
   *  holder is unknown. */
  readRawStreamBytes(stream: PdfStream): Uint8Array;
  /** A PICTURE's bytes, decrypted, with the NON-image filters of its chain undone, and the image filter left for the
   *  image decoders (`undefined` when there is none). The reading an image decoder wants when `/Filter` is a CHAIN,
   *  such as a JPEG compressed again with Flate (`streams.ts#decodeToImageFilter`). */
  readImageStream(stream: PdfStream): { readonly imageFilter: string | undefined; readonly data: Uint8Array };
  /** The pages, in the order the tree gives them. */
  readPages(): readonly PdfPageEntry[];
}

/** What the page-tree walk needs of the document: nothing but two lookups. */
interface ObjectLookups {
  resolve(value: PdfValue | undefined): PdfValue | undefined;
  resolveDictionary(value: PdfValue | undefined): PdfDictionary | undefined;
}

type Rectangle = readonly [number, number, number, number];

/** §7.9.5: a rectangle is a pair of OPPOSITE corners, in either order. */
const normalizeRectangle = ([firstX, firstY, secondX, secondY]: Rectangle): Rectangle => [
  Math.min(firstX, secondX),
  Math.min(firstY, secondY),
  Math.max(firstX, secondX),
  Math.max(firstY, secondY),
];

/** The overlap of two normalised rectangles, or `undefined` when they do not overlap. */
function intersectRectangles(one: Rectangle, other: Rectangle): Rectangle | undefined {
  const x0 = Math.max(one[0], other[0]);
  const y0 = Math.max(one[1], other[1]);
  const x1 = Math.min(one[2], other[2]);
  const y1 = Math.min(one[3], other[3]);
  return x0 < x1 && y0 < y1 ? [x0, y0, x1, y1] : undefined;
}

/** A rectangle of four numbers, references followed; `undefined` when the entry is absent or is not one. */
function readRectangle(lookups: ObjectLookups, dict: PdfDictionary, key: string): Rectangle | undefined {
  const array = lookups.resolve(dict.get(key));
  if (array?.kind !== "array" || array.items.length !== 4) return undefined;
  const numbers = array.items.map((item) => {
    const value = lookups.resolve(item);
    return value?.kind === "number" && Number.isFinite(value.value) ? value.value : undefined;
  });
  if (numbers.some((value) => value === undefined)) return undefined;
  return normalizeRectangle(numbers as unknown as Rectangle);
}

/** The inheritable attributes of §7.7.3.4 Table 30, as the walk carries them down the tree. */
interface InheritedAttributes {
  readonly resources: PdfDictionary | undefined;
  readonly mediaBox: Rectangle | undefined;
  readonly cropBox: Rectangle | undefined;
  readonly rotate: number;
}

const NO_INHERITED_ATTRIBUTES: InheritedAttributes = {
  resources: undefined,
  mediaBox: undefined,
  cropBox: undefined,
  rotate: 0,
};

/** The attributes of one node: its own where it declares them, its parent's otherwise (§7.7.3.4). */
function readInheritedAttributes(
  lookups: ObjectLookups,
  dict: PdfDictionary,
  parent: InheritedAttributes,
): InheritedAttributes {
  const rotate = lookups.resolve(dict.get("Rotate"));
  return {
    resources: lookups.resolveDictionary(dict.get("Resources")) ?? parent.resources,
    mediaBox: readRectangle(lookups, dict, "MediaBox") ?? parent.mediaBox,
    cropBox: readRectangle(lookups, dict, "CropBox") ?? parent.cropBox,
    rotate: rotate?.kind === "number" ? rotate.value : parent.rotate,
  };
}

/** Table 30: `/Rotate` shall be a multiple of 90; any other value reads as 0. */
function normalizeRotate(rotate: number): number {
  if (!Number.isInteger(rotate) || rotate % 90 !== 0) return 0;
  return ((rotate % 360) + 360) % 360;
}

function createPageEntry(ref: PdfReference, dict: PdfDictionary, inherited: InheritedAttributes): PdfPageEntry {
  const { mediaBox, cropBox } = inherited;
  // MediaBox is required (Table 30): a page whose size nothing declares cannot be laid out, and we invent no size.
  if (mediaBox === undefined) throw new PdfObjectsRefusal("page-box", ref.objectNumber);
  const view = cropBox === undefined ? mediaBox : (intersectRectangles(cropBox, mediaBox) ?? mediaBox);
  return {
    reference: ref,
    dictionary: dict,
    visibleBox: view,
    rotation: normalizeRotate(inherited.rotate),
    resources: inherited.resources,
  };
}

interface PageTreeNode {
  readonly ref: PdfReference;
  readonly dict: PdfDictionary;
  readonly inherited: InheritedAttributes;
  readonly depth: number;
}

/** The kids of one intermediate node, pushed so that the stack hands them back in the file's order (§7.7.3.2).
 *  THE PAGES CEILING IS CHECKED HERE, when pushing, not only at the popped leaf: a flat `/Kids` of hundreds of
 *  thousands of references — a few megabytes with an object stream — would otherwise make every child be resolved,
 *  parsed and pushed BEFORE any refusal. */
function pushKids(
  lookups: ObjectLookups,
  node: PageTreeNode,
  kids: readonly PdfValue[],
  stack: PageTreeNode[],
  foundCount: number,
): void {
  if (node.depth >= MAX_PAGE_TREE_DEPTH) throw new PdfObjectsRefusal("page-tree", node.ref.objectNumber);
  if (foundCount + stack.length + kids.length > MAX_PAGES)
    throw new PdfObjectsRefusal("page-tree", node.ref.objectNumber);
  for (let index = kids.length - 1; index >= 0; index -= 1) {
    const ref = kids[index];
    if (ref?.kind !== "ref") throw new PdfObjectsRefusal("page-tree", node.ref.objectNumber);
    const dict = lookups.resolveDictionary(ref);
    if (dict === undefined) throw new PdfObjectsRefusal("page-tree", ref.objectNumber);
    stack.push({
      ref,
      dict,
      inherited: readInheritedAttributes(lookups, dict, node.inherited),
      depth: node.depth + 1,
    });
  }
}

/** §7.7.3: the leaves of the page tree, in order. An explicit stack, so depth is a counter checked before each
 *  descent and never the call stack; a node seen twice is a loop and refuses the document. */
function walkPageTree(lookups: ObjectLookups, trailer: PdfDictionary): readonly PdfPageEntry[] {
  const catalog = lookups.resolveDictionary(trailer.get("Root"));
  const treeRef = catalog?.get("Pages");
  const tree = lookups.resolveDictionary(treeRef);
  if (tree === undefined || treeRef?.kind !== "ref") throw new PdfObjectsRefusal("page-tree");

  const found: PdfPageEntry[] = [];
  const visited = new Set<number>();
  const stack: PageTreeNode[] = [
    {
      ref: treeRef,
      dict: tree,
      inherited: readInheritedAttributes(lookups, tree, NO_INHERITED_ATTRIBUTES),
      depth: 0,
    },
  ];

  while (stack.length > 0) {
    const node = stack.pop() as PageTreeNode;
    if (visited.has(node.ref.objectNumber)) throw new PdfObjectsRefusal("page-tree", node.ref.objectNumber);
    visited.add(node.ref.objectNumber);

    const type = lookups.resolve(node.dict.get("Type"));
    const kids = lookups.resolve(node.dict.get("Kids"));
    const isLeaf = type?.kind === "name" ? type.value === "Page" : kids?.kind !== "array";
    if (isLeaf) {
      if (found.length >= MAX_PAGES) throw new PdfObjectsRefusal("page-tree");
      found.push(createPageEntry(node.ref, node.dict, node.inherited));
      continue;
    }
    if (kids?.kind !== "array") throw new PdfObjectsRefusal("page-tree", node.ref.objectNumber);
    pushKids(lookups, node, kids.items, stack, found.length);
  }
  return found;
}

/** §7.6: what the trailer says about encryption, as the plain data `pdf-decrypt.ts` takes; `undefined` when the
 *  document is in the clear. Exported for the decryption tests (`../pdf-decrypt.test.ts`). */
export function readStandardSecurity(lookups: ObjectLookups, trailer: PdfDictionary): StandardSecurity | undefined {
  const encrypt = lookups.resolveDictionary(trailer.get("Encrypt"));
  if (encrypt === undefined) return undefined;
  const filter = lookups.resolve(encrypt.get("Filter"));
  // Only the standard security handler (§7.6.3) is read; anything else is refused rather than half-read.
  if (filter?.kind !== "name" || filter.value !== "Standard") throw new PdfObjectsRefusal("encrypted");

  const readInteger = (key: string, fallback: number): number => {
    const value = lookups.resolve(encrypt.get(key));
    return value?.kind === "number" ? value.value : fallback;
  };
  const readString = (key: string): Uint8Array => {
    const value = lookups.resolve(encrypt.get(key));
    return value?.kind === "string" ? value.bytes : new Uint8Array(0);
  };
  const encryptMetadata = lookups.resolve(encrypt.get("EncryptMetadata"));
  const id = lookups.resolve(trailer.get("ID"));
  const idFirst = id?.kind === "array" ? lookups.resolve(id.items[0]) : undefined;

  return {
    v: readInteger("V", 0),
    r: readInteger("R", 0),
    lengthBits: readInteger("Length", 40),
    o: readString("O"),
    u: readString("U"),
    p: readInteger("P", 0),
    idFirst: idFirst?.kind === "string" ? idFirst.bytes : new Uint8Array(0),
    encryptMetadata: encryptMetadata?.kind === "bool" ? encryptMetadata.value : true,
  };
}

interface Decryptor {
  decryptStream(num: number, gen: number, data: Uint8Array): Uint8Array;
}

/** One stream's bytes: decrypted first when the document is encrypted (§7.6.2 decrypts with the object number AND the
 *  generation number of the object that HOLDS the stream), then decoded — §7.6.1 applies encryption after the
 *  filters, so it is undone before them, on a buffer that now starts at 0. */
function decodeOwnedStream(
  bytes: Uint8Array,
  stream: PdfStream,
  owner: PdfReference | undefined,
  decryptor: Decryptor | undefined,
): Uint8Array {
  if (decryptor === undefined) return decodeStream(bytes, stream);
  // An encrypted stream whose holder we do not know cannot be decrypted, and its raw bytes are not its bytes:
  // a refusal, never plausible-looking wrong data.
  if (owner === undefined) throw new PdfObjectsRefusal("encrypted");
  const raw = decryptor.decryptStream(
    owner.objectNumber,
    owner.generationNumber,
    bytes.subarray(stream.start, stream.start + stream.length),
  );
  return decodeStream(raw, { ...stream, start: 0, length: raw.length });
}

/** §7.6.2: in an encrypted document the STRINGS are encrypted too, with the same object key as its streams — so a
 *  string read without this is ciphertext handed over as if it were text. Rebuilt rather than mutated, and the
 *  recursion is bounded by the parser's own nesting ceiling (`MAX_NESTING_DEPTH`), which the value has already passed
 *  to exist at all.
 *  NOT applied to an object that lives in an object STREAM (§7.5.7: the container was decrypted as a whole, its
 *  members never again), nor to the `/Encrypt` dictionary itself (§7.6.1: its strings are in the clear). */
function decryptStrings(value: PdfValue, objectNumber: number, generation: number, decryptor: Decryptor): PdfValue {
  switch (value.kind) {
    case "string":
      return { kind: "string", bytes: decryptor.decryptStream(objectNumber, generation, value.bytes) };
    case "array":
      return {
        kind: "array",
        items: value.items.map((item) => decryptStrings(item, objectNumber, generation, decryptor)),
      };
    case "dict":
      return { kind: "dict", entries: decryptEntries(value.entries, objectNumber, generation, decryptor) };
    case "stream":
      return { ...value, dictionary: decryptEntries(value.dictionary, objectNumber, generation, decryptor) };
    case "null":
    case "bool":
    case "number":
    case "name":
    case "ref":
      return value;
    default: {
      value satisfies never;
      return value;
    }
  }
}

/** The entries of a dictionary, each value with its strings decrypted (`decryptStrings`), in the same order. */
function decryptEntries(
  entries: PdfDictionary,
  objectNumber: number,
  generation: number,
  decryptor: Decryptor,
): Map<string, PdfValue> {
  const decrypted = new Map<string, PdfValue>();
  for (const [key, entry] of entries) decrypted.set(key, decryptStrings(entry, objectNumber, generation, decryptor));
  return decrypted;
}

/** A value kept in a cache that holds at most `max` of them, the oldest leaving first. Exported for its test:
 *  `MAX_OBJECT_STREAM_CACHE` is a COST ceiling, so nothing it does changes a verdict, and the only way to see it
 *  bite is to watch the eviction itself. */
export function remember<K, V>(cache: Map<K, V>, key: K, value: V, max: number): V {
  if (cache.size >= max) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(key, value);
  return value;
}

/** The decryptor read ONCE, its refusal KEPT: without keeping it, the second call would find no decryptor, take the
 *  clear-document path and decode ciphertext as if it were plain — plausible-looking wrong bytes, the one thing this
 *  module promises never to produce.
 *  What the key is derived from is read PLAIN FOR GOOD, before, during and after the build, and never asks for the
 *  decryptor (`openPdfObjects#isPlainForGood`): the `/Encrypt` dictionary's own object, the object a trailer `/ID`
 *  reference names (or the indirect elements of a direct `/ID` array), and the objects behind the dictionary's string
 *  entries (`/O`, `/U`, `/OE`, `/UE`, `/Perms`) — ISO 32000-1 §7.6.1 (the strings of the encryption dictionary are not
 *  encrypted), §7.5.5 and §14.4 (`/ID`, which enters the key, §7.6.3.3). Any OTHER object the build reads (an entry
 *  such as `/EncryptMetadata` may name any object) is read without decryption for THE BUILD ONLY (`buildObjects`), and
 *  decrypted when read after it. Only a
 *  GENUINE LOOP refuses (`encrypt-reentrant`, a refusal for security: a file shaped so that decrypting is needed to
 *  read what the decryptor needs, not one that wants a password): a stream of the file decoded while the decryptor is
 *  built (an object stream holding one of those values), or the object whose read asked for the decryptor reached
 *  again (`readObject`). */
function memoizeDecryptor(lookups: ObjectLookups, trailer: PdfDictionary): DecryptorAccess {
  let hasRead = false;
  let building = false;
  let decryptor: Decryptor | undefined;
  let refusal: unknown;
  const get = (): Decryptor | undefined => {
    if (building) throw new PdfObjectsRefusal("encrypt-reentrant");
    if (!hasRead) {
      hasRead = true;
      building = true;
      try {
        decryptor = readDecryptor(lookups, trailer);
      } catch (error) {
        refusal = error;
      } finally {
        building = false;
      }
    }
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the refusal caught on the first call, thrown again as caught (`allowRethrowing` covers only a throw inside the catch).
    if (refusal !== undefined) throw refusal;
    return decryptor;
  };
  return Object.assign(get, { isBuilding: () => building });
}

/** The decryptor of a document, read once (`memoizeDecryptor`), and whether it is being built at this moment. */
type DecryptorAccess = (() => Decryptor | undefined) & { readonly isBuilding: () => boolean };

/** The decryptor of an encrypted document. A user password we do not have, or an algorithm `pdf-decrypt.ts` does not
 *  implement, is a REFUSAL: we never half-read a document. */
function readDecryptor(lookups: ObjectLookups, trailer: PdfDictionary): Decryptor | undefined {
  const security = readStandardSecurity(lookups, trailer);
  if (security === undefined) return undefined;
  const outcome = evaluateStandardSecurity(security);
  if (outcome.kind !== "decryptor") throw new PdfObjectsRefusal("encrypted");
  return outcome.decryptor;
}

/** The three readers of a stream's bytes. Function properties, not methods: the caller destructures them, and none
 *  reads `this`. */
interface StreamReaders {
  readonly readStreamBytes: (stream: PdfStream) => Uint8Array;
  readonly readRawStreamBytes: (stream: PdfStream) => Uint8Array;
  readonly readImageStream: (stream: PdfStream) => {
    readonly imageFilter: string | undefined;
    readonly data: Uint8Array;
  };
}

/** The three ways to read a stream's bytes: decoded (`readStreamBytes`), decrypted only (`readRawStreamBytes`), and a
 *  picture's (`readImageStream`: decrypted, its non-image filters undone, the image filter named). All three are
 *  paid for out of the document's one budget (`spend`). */
function createStreamReaders(
  bytes: Uint8Array,
  spend: (count: number) => void,
  owners: ReadonlyMap<number, PdfReference>,
  decryptor: () => Decryptor | undefined,
): StreamReaders {
  function readStreamBytes(stream: PdfStream): Uint8Array {
    const type = stream.dictionary.get("Type");
    // §7.6.1: a cross-reference stream is never encrypted — it has to be read to find the `/Encrypt` dictionary in
    // the first place. BUT IT IS PAID FOR LIKE THE OTHERS: the `/Type` is chosen by the FILE, on any stream, so a
    // `/Contents` naming ten times a stream marked `/Type /XRef` would otherwise decompress ten bombs with nothing on
    // the budget. Decryption is what is skipped here, never the expense.
    if (type?.kind === "name" && type.value === "XRef") {
      const raw = decodeStream(bytes, stream);
      spend(raw.length);
      return raw;
    }
    const decoded = decodeOwnedStream(bytes, stream, owners.get(stream.start), decryptor());
    spend(decoded.length);
    return decoded;
  }

  /** The raw bytes of a stream: decrypted with its holder's key when the document is encrypted, never decoded. */
  function readRawStreamBytes(stream: PdfStream): Uint8Array {
    const span = bytes.subarray(stream.start, stream.start + stream.length);
    const activeDecryptor = decryptor();
    if (activeDecryptor === undefined) {
      spend(span.length);
      return span;
    }
    const owner = owners.get(stream.start);
    if (owner === undefined) throw new PdfObjectsRefusal("encrypted");
    const raw = activeDecryptor.decryptStream(owner.objectNumber, owner.generationNumber, span);
    spend(raw.length);
    return raw;
  }

  /** A picture's bytes: decrypted like `readRawStreamBytes`, then the NON-image filters of the chain undone. What the
   *  undoing produces is paid for too — inflating a Flate-wrapped JPEG costs as much as inflating anything else. */
  function readImageStream(stream: PdfStream): { readonly imageFilter: string | undefined; readonly data: Uint8Array } {
    const raw = readRawStreamBytes(stream);
    const picture = decodeToImageFilter(raw, stream.dictionary);
    if (picture.data !== raw) spend(picture.data.length);
    return picture;
  }

  return { readStreamBytes, readRawStreamBytes, readImageStream };
}

/** The one refusal of a read that depends on the path the object was reached by, never remembered as the object's
 *  failure (`objectOf`): `ref-hops` — a chain of `/Length` reads too deep from where it started, which a shorter path
 *  to the same object does not meet. Every other refusal is fixed by the file, the `reading` guard's
 *  `length-unresolved` included: a `/Length` loop fails the same way from wherever it is entered. */
const isContextRefusal = (error: PdfObjectsRefusal): boolean => error.reason === "ref-hops";

/** A fresh cumulative budget: each call adds to what was spent, and past `MAX_DOCUMENT_BYTES` it refuses. */
function createDocumentBudget(): (count: number) => void {
  let spent = 0;
  return (count) => {
    spent += count;
    if (spent > MAX_DOCUMENT_BYTES) throw new PdfObjectsRefusal("document-too-large");
  };
}

/** A value with its references followed through `objectOf`, at most `MAX_REFERENCE_HOPS` of them. */
function followReferences(
  value: PdfValue | undefined,
  objectOf: (objectNumber: number) => PdfValue | undefined,
): PdfValue | undefined {
  let current = value;
  let hops = 0;
  while (current?.kind === "ref") {
    hops += 1;
    if (hops > MAX_REFERENCE_HOPS) throw new PdfObjectsRefusal("ref-hops", current.objectNumber);
    current = objectOf(current.objectNumber);
  }
  return current;
}

export function openPdfObjects(bytes: Uint8Array): PdfObjectsDocument {
  /** THE ONLY CUMULATIVE BUDGET of the reader (`MAX_DOCUMENT_BYTES`): the bytes parsed and decompressed, the same
   *  stream counted at each read. It is created BEFORE `readXref` and passed into it, because reading the
   *  cross-reference chain decompresses too: declared here, it covers the document from the first byte to the last. */
  const spend = createDocumentBudget();
  const xref: Xref = readXref(bytes, spend);
  const objects = new Map<number, PdfValue | undefined>();
  /** The objects read WITHOUT decryption while the decryptor is built (`memoizeDecryptor`), for that build only: once
   *  the decryptor exists, a read of the same object reads and decrypts it again. Kept apart from `objects`, because
   *  an `/Encrypt` entry may name ANY object (`/EncryptMetadata 6 0 R`, a reader falling back on a wrong type), and its
   *  plain read must never become that object (fourth counter-review of formes-1.0.2). */
  const buildObjects = new Map<number, PdfValue | undefined>();
  /** The objects whose read failed, and the refusal each threw (`objectOf`). */
  const failed = new Map<number, PdfObjectsRefusal>();
  const containers = new Map<number, ObjectStreamMembers>();
  /** Objects whose reading is under way, so a `/Length` that points back at one is refused, never followed. */
  const reading = new Set<number>();
  /** Which object a stream came from, by the offset of its first data byte: §7.6.2 decrypts a stream with the
   *  object number AND generation number of the object that holds it, and a `PdfStream` does not carry them. */
  const owners = new Map<number, PdfReference>();

  function resolve(value: PdfValue | undefined): PdfValue | undefined {
    return followReferences(value, objectOf);
  }

  function resolveDictionary(value: PdfValue | undefined): PdfDictionary | undefined {
    const resolved = resolve(value);
    if (resolved?.kind === "dict") return resolved.entries;
    return resolved?.kind === "stream" ? resolved.dictionary : undefined;
  }

  const lookups: ObjectLookups = { resolve, resolveDictionary };
  const decryptor = memoizeDecryptor(lookups, xref.trailer);
  /** The object that HOLDS the `/Encrypt` dictionary, whose own strings are never encrypted (§7.6.1). */
  const encryptRef = xref.trailer.get("Encrypt");
  const encryptObjectNumber = encryptRef?.kind === "ref" ? encryptRef.objectNumber : undefined;
  /** The objects read plain FOR GOOD (`isPlainForGood`), as they are found. */
  const plainForGood = new Set<number>();
  /** The objects whose read is waiting on the decryptor: reached again, that is the loop `encrypt-reentrant`. */
  const awaitingDecryptor = new Set<number>();
  let plainReferences:
    { readonly id: ReadonlyMap<number, PdfValue["kind"]>; readonly strings: Set<number> } | undefined;

  /** The references the decryptor's key is derived from, with the kind each must have to be plain for good: a trailer
   *  `/ID` reference (an array) or the indirect elements of a direct `/ID` array (strings), and the `/Encrypt`
   *  dictionary's STRING entries (`/O`, `/U`, `/OE`, `/UE`, `/Perms`, strings). Read once; a dictionary that cannot be
   *  read gives none (the decryptor's build then says why). */
  function readPlainReferences(): NonNullable<typeof plainReferences> {
    if (plainReferences !== undefined) return plainReferences;
    const id = new Map<number, PdfValue["kind"]>();
    const strings = new Set<number>();
    const idEntry = xref.trailer.get("ID");
    if (idEntry?.kind === "ref") id.set(idEntry.objectNumber, "array");
    if (idEntry?.kind === "array")
      for (const item of idEntry.items) if (item.kind === "ref") id.set(item.objectNumber, "string");
    plainReferences = { id, strings };
    try {
      const encrypt = encryptRef?.kind === "dict" ? encryptRef.entries : resolveDictionary(encryptRef);
      for (const key of ["O", "U", "OE", "UE", "Perms"]) {
        const entry = encrypt?.get(key);
        if (entry?.kind === "ref") strings.add(entry.objectNumber);
      }
    } catch {
      // No string entry is known: none is plain for good.
    }
    return plainReferences;
  }

  /** Whether an object is read plain FOR GOOD, never asking the decryptor: the key is derived from it — ISO 32000-1
   *  §7.6.1 (the strings of the encryption dictionary are not encrypted), §7.5.5 and §14.4 (the trailer's `/ID`, which
   *  enters the key, §7.6.3.3). Only when it has the kind its place requires: an `/Encrypt` entry pointing at the catalog
   *  does not make the catalog plain. */
  function isPlainForGood(objectNumber: number, value: PdfValue): boolean {
    if (objectNumber === encryptObjectNumber) return true;
    const references = readPlainReferences();
    const idKind = references.id.get(objectNumber);
    // §14.4 and §7.5.5: `/ID` is an array of TWO byte strings; any other array is not the file identifier.
    if (idKind === "array")
      return value.kind === "array" && value.items.length === 2 && value.items.every((item) => item.kind === "string");
    if (idKind !== undefined) return value.kind === idKind;
    return references.strings.has(objectNumber) && value.kind === "string";
  }
  const { readStreamBytes, readRawStreamBytes, readImageStream } = createStreamReaders(bytes, spend, owners, decryptor);

  /** §7.3.8.2: the integer a `/Length` reference names, or `undefined` when it cannot be had. */
  function resolveLength(ref: PdfReference): number | undefined {
    const value = objectOf(ref.objectNumber);
    return value?.kind === "number" && Number.isInteger(value.value) && value.value >= 0 ? value.value : undefined;
  }

  /** The members of an object stream, read once per container, in a small bounded cache. */
  function membersOf(containerNumber: number): ObjectStreamMembers {
    const known = containers.get(containerNumber);
    if (known !== undefined) return known;
    const container = objectOf(containerNumber);
    if (container?.kind !== "stream") throw new PdfObjectsRefusal("object-stream", containerNumber);
    const type: PdfValue | undefined = container.dictionary.get("Type");
    if (type?.kind !== "name" || type.value !== "ObjStm") throw new PdfObjectsRefusal("object-stream", containerNumber);
    const members = readObjectStream(bytes, container, (_, stream) => readStreamBytes(stream));
    return remember(containers, containerNumber, members, MAX_OBJECT_STREAM_CACHE);
  }

  function objectAtOffset(objectNumber: number, offset: number, generation: number): PdfValue {
    if (offset >= bytes.length) throw new PdfObjectsRefusal("xref-stale", objectNumber);
    // A parse that FAILED read bytes too: the ones IT read are charged (`spend`), once, since `objectOf` remembers the
    // failure; a `/Length` object it read on the way was charged by its own parse.
    // ⚠️ BOUNDED LIMIT, written: a `/Length` object written INSIDE this object's stream bytes is charged twice — once by
    // its own parse, once within this object's span. At most twice per byte, since each object is read once; not worth
    // a map of byte ranges.
    const parsed = parseIndirectObject(bytes, offset, resolveLength, spend);
    // The bytes read AND the nodes retained: two source bytes can retain one node, and the node is what weighs.
    spend(parsed.end - offset + parsed.nodes * HEAP_BYTES_PER_NODE);
    // THE CHECK that no byte scan makes: the table promised this object, GENERATION included — §7.3.10 makes the
    // generation number half of an object's identity, and an incremental update that bumps it while the old object
    // still sits at the offset is exactly how a table goes stale.
    if (parsed.objectNumber !== objectNumber || parsed.generationNumber !== generation)
      throw new PdfObjectsRefusal("xref-stale", objectNumber);
    if (parsed.value.kind === "stream")
      owners.set(parsed.value.start, {
        kind: "ref",
        objectNumber: parsed.objectNumber,
        generationNumber: parsed.generationNumber,
      });
    // What the key is derived from is plain for good (`isPlainForGood`); any other object read while the decryptor is
    // built is read plain FOR THE BUILD only (`buildObjects`), and decrypted when read after it.
    if (isPlainForGood(objectNumber, parsed.value)) {
      plainForGood.add(objectNumber);
      return parsed.value;
    }
    if (decryptor.isBuilding()) return parsed.value;
    awaitingDecryptor.add(objectNumber);
    let activeDecryptor: Decryptor | undefined;
    try {
      activeDecryptor = decryptor();
    } finally {
      awaitingDecryptor.delete(objectNumber);
    }
    return activeDecryptor === undefined
      ? parsed.value
      : decryptStrings(parsed.value, parsed.objectNumber, parsed.generationNumber, activeDecryptor);
  }

  function objectInContainer(objectNumber: number, containerNumber: number): PdfValue {
    const members = membersOf(containerNumber);
    // READING A MEMBER IS WORK, and it is counted: an object stream may name the SAME member thousands of times, each
    // one parsed then kept apart — two thousand pairs pointing at a one-megabyte dictionary fit in twenty kilobytes.
    spend(members.extentOf(objectNumber));
    const member = members.readMemberValue(objectNumber);
    // The table said this container holds the object and it does not: the table is stale.
    if (member === undefined) throw new PdfObjectsRefusal("xref-stale", objectNumber);
    // The nodes too, as on the uncompressed path: the compressed path is the one a hostile input builds for a few
    // kilobytes.
    spend(member.nodes * HEAP_BYTES_PER_NODE);
    return member.value;
  }

  /** One object by number, read once — and a read that FAILED, failed once: the same refusal is thrown again without
   *  reading again. Since an unreadable XObject is skipped instead of refusing the document (decisions of 24/11 and
   *  29/11/2026), a page drawing it two hundred times parsed it two hundred times, uncharged (12 s for a 1 MB object).
   *  Keyed by number: the table gives each number one entry, its generation included. NOT remembered: a refusal that
   *  depends on what else is being read at that moment (`isContextRefusal`), nor anything that is not a refusal of
   *  ours. */
  function objectOf(objectNumber: number): PdfValue | undefined {
    if (objects.has(objectNumber)) return objects.get(objectNumber);
    if (decryptor.isBuilding()) {
      if (buildObjects.has(objectNumber)) return buildObjects.get(objectNumber);
    } else if (buildObjects.size > 0) {
      // The build is over: its plain reads go, and the next read of each object decrypts it.
      buildObjects.clear();
    }
    const failure = failed.get(objectNumber);
    if (failure !== undefined) throw failure;
    const entry = xref.entries.get(objectNumber);
    if (entry === undefined) return undefined;
    try {
      return readObject(objectNumber, entry);
    } catch (error) {
      if (error instanceof PdfObjectsRefusal && !isContextRefusal(error)) failed.set(objectNumber, error);
      throw error;
    }
  }

  /** The reading of one object the table places, guarded against cycles and a descent too deep. */
  function readObject(objectNumber: number, entry: XrefEntry): PdfValue {
    // An object reached again while being read: a `/Length` loop (`length-unresolved`, during the build too) — or the
    // object whose read is waiting on the decryptor, named by `/Encrypt` (`/O 1 0 R`): decryption needed to read what
    // the decryptor needs (`encrypt-reentrant`).
    if (reading.has(objectNumber))
      throw new PdfObjectsRefusal(
        awaitingDecryptor.has(objectNumber) ? "encrypt-reentrant" : "length-unresolved",
        objectNumber,
      );
    // §7.3.8.2: an indirect `/Length` goes back down into `objectOf`, and that descent is RECURSIVE. Without this
    // count, a thousand streams each of whose `/Length` points at the next would overflow the CALL STACK — a
    // `RangeError`, not a refusal. `MAX_REFERENCE_HOPS` in `resolve` counts only its own hops, and `reading` only cycles.
    if (reading.size >= MAX_REFERENCE_HOPS) throw new PdfObjectsRefusal("ref-hops", objectNumber);
    reading.add(objectNumber);
    try {
      const value =
        entry.kind === "offset"
          ? objectAtOffset(objectNumber, entry.offset, entry.generationNumber)
          : objectInContainer(objectNumber, entry.container);
      // Read for the decryptor, without it: kept for its build only — unless plain for good (`isPlainForGood`).
      if (decryptor.isBuilding() && !plainForGood.has(objectNumber)) buildObjects.set(objectNumber, value);
      else objects.set(objectNumber, value);
      return value;
    } finally {
      reading.delete(objectNumber);
    }
  }

  let cachedPages: readonly PdfPageEntry[] | undefined;
  const pages = (): readonly PdfPageEntry[] => (cachedPages ??= walkPageTree(lookups, xref.trailer));

  return {
    readTrailer: () => xref.trailer,
    resolve,
    resolveDictionary,
    readStreamBytes,
    readRawStreamBytes,
    readImageStream,
    readPages: pages,
  };
}

/** The name a value holds, or `undefined` for anything else. */
const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

/** The one filter of a stream, as a name: `/Filter /X`, or `/Filter [/X]` (a one-element array, the same thing). */
export function readSingleFilter(doc: PdfObjectsDocument, dict: ReadonlyMap<string, PdfValue>): string | undefined {
  const filter = doc.resolve(dict.get("Filter"));
  if (filter?.kind === "array") return filter.items.length === 1 ? readName(doc.resolve(filter.items[0])) : undefined;
  return readName(filter);
}

/** The IMAGE filter of a picture: alone, or the LAST of a chain whose other filters the stream reader undoes itself
 *  (`readImageStream`). `undefined` when the picture carries no image filter at all — then its bytes are samples, and
 *  `readStreamBytes` reads them. What an image decoder must ask instead of `readSingleFilter`, which answers `undefined` for
 *  a chain of two and would leave a Flate-wrapped JPEG unread. */
export function readImageFilter(doc: PdfObjectsDocument, dict: ReadonlyMap<string, PdfValue>): string | undefined {
  const filter = doc.resolve(dict.get("Filter"));
  const last = filter?.kind === "array" ? readName(doc.resolve(filter.items.at(-1))) : readName(filter);
  return last !== undefined && IMAGE_FILTERS.has(last) ? last : undefined;
}
