/** The GLYPHS a page paints, read by OUR reader (ISO 32000-1 §9.4.3 for the text-showing operators, §9.3.3 for the word
 *  space, §9.10.2 for the mapping to Unicode).
 *  Decides: nothing about geometry — no matrix, no position, no order. It only gives the THREE fields that
 *  `glyph-positions.ts` reads from each glyph: its text (`unicode`), its advance in thousandths of an em (`width`) and
 *  whether it carries the word space (`isSpace`). It decides one thing: a font that does not know what a code paints
 *  returns `undefined` rather than an invented character.
 *  §9.3.3: `Tw` applies only to code 32 of a ONE-byte font — never to a isComposite font, even if its code is 32.
 *  🔴 ONE PAGE AT A TIME, ON DEMAND: returning the glyphs of ALL the pages at once would hold tens of millions of
 *  objects for a long document before any bound could count them, whereas the bounds hold per page. Opening therefore
 *  reads no page: it says how many there are, and each page is read when asked for.
 *  NOT here: glyph positions and matrices (`extractor/glyph-positions.ts`), runs (`extractor/glyph-runs.ts`), the
 *  boundary that chooses the source (`extractor/pdf-source.ts`), the text of a code (`pdf-fonts/font-text.ts`) and its
 *  advance (`pdf-fonts/widths.ts`). */

import { MAX_FORM_CALLS_PER_PAGE } from "./pdf-objects/bounds";
import { readContentOperators, type ContentOperator } from "./pdf-objects/content";
import { pageContentOf, parsedFormOf } from "./pdf-page-content";
import { openPdfObjects, type PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfValue } from "./pdf-objects/objects";
import { readOptionalPart, PdfObjectsRefusal } from "./pdf-objects/refusal";
import { readFontDeclaredText, readFontText, type FontTextMemo } from "./pdf-fonts/font-text";
import type { TableBudget } from "./pdf-fonts/table-budget";
import { findUnicodeCodeForm, splitUnicodeCodes } from "./pdf-fonts/predefined-cmaps";
import { readFontWidths } from "./pdf-fonts/widths";
import { GRAPHICS_STATE_MAX_DEPTH } from "./pdf-ops";
import { MAX_FILTERED_GLYPHS } from "./pdf-hidden-text";

/** A painted glyph, reduced to what the position layer reads. `undefined` text = we abstain. */
export interface DecodedGlyph {
  readonly unicode: string | undefined;
  readonly width: number | undefined;
  readonly isSpace: boolean;
  /** WHO read this glyph, and that distinction decides what we publish.
   *  - `"ours"`: read with the font the page declares. A missing `unicode` is then an INFORMED ABSTENTION —
   *    we have the font and its encoding, and nothing says what this code paints. We publish nothing rather than
   *    read the code as a code point.
   *  - `"default-font"`: the page declares NO font under the name used, and we read with the default one
   *    (`FALLBACK_FONT`). That is a reading, not an abstention.
   *  - `"not-ours"`: we know we LACK the machinery to read this font — a Type0 whose `/Encoding` is a PREDEFINED CMap
   *    (§9.7.5.2) other than the Identity and Unicode ones. This is not a verdict on the file, it is an ignorance on
   *    our side: the glyph has neither text nor advance, and a page showing such a glyph carries a `pdf-text-unread`
   *    notice of reason `font`. A font whose tables threw (`buildFontCodeReader`) reads the same. */
  readonly read: "ours" | "default-font" | "not-ours";
}

/** §8.10: forms nested deeper are not followed. */
export const MAX_FORM_DEPTH = 8;
const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

/** How the codes of the current font are read: their text, their widths, their code space. NOT the text state of the
 *  norm (§9.3.1, all its parameters): only what we derive from the one parameter that names the font (`Tf`), which
 *  `q`/`Q` save and restore with the rest of the graphics state (§8.4.1, Table 52). */
export interface FontCodeReader {
  text: (code: number) => string | undefined;
  width: (code: number) => number | undefined;
  /** The CODES of a painted string. One byte per code for a simple font, two for a Type0 in `Identity`
   *  or `UCS2`, and TWO OR FOUR for a `UTF16`, whose code space carries a range of surrogate
   *  pairs (`pdf-fonts/predefined-cmaps.ts#splitUnicodeCodes`). */
  codesOf: (bytes: Uint8Array) => number[];
  /** True for a ONE-byte-per-code font, the only one to which §9.3.3 applies the word space. */
  isSingleByte: boolean;
  /** What the CMap DECLARES for a code where the filter refused to publish: the half-pair of an emoji, which a
   *  neighbouring code completes (`pdf-fonts/font-text.ts#readFontDeclaredText`). Used for pairing, and nothing else. */
  declared: (code: number) => string | undefined;
  /** Who reads this font: see `DecodedGlyph.read`. */
  read: DecodedGlyph["read"];
}

/** 🔴 THE DEFAULT FONT.
 *  WHY IT EXISTS: a stream may paint with a name that the page resources do not declare — `/Helvetica 10 Tf` with no
 *  entry in `/Font`. That is outside §9.6, but real producers do it. Without a default font a WHOLE SENTENCE of such a
 *  document disappeared (`pdf-synthetic-italic-order.test.ts`).
 *  WHAT IT IS is held by a TEST (`pdf-glyph-source.test.ts`, the default-font block): Helvetica, WinAnsiEncoding, and
 *  a SIMPLE font — one byte per code.
 *  Written limit: if the font really used was COMPOSITE, reading its codes on one byte invents two where one was
 *  needed. */
const FALLBACK_FONT: PdfDictionary = new Map<string, PdfValue>([
  ["BaseFont", { kind: "name", value: "Helvetica" }],
  ["Subtype", { kind: "name", value: "Type1" }],
  ["Encoding", { kind: "name", value: "WinAnsiEncoding" }],
]);

/** A font we cannot read: neither text nor advance.
 *  ⚠️ `bytesPerCode` STILL COUNTS: it decides how many glyphs the string paints, so where the next ones fall. For a
 *  COMPOSITE font two bytes per code are kept — what the fixed-width predefined CMaps like `UniCNS-UCS2-H` do. For a
 *  MIXED-byte CMap (`90ms-RKSJ-H`, §9.7.6.2) the count may be wrong: we do not know where its glyphs start. */
const createUnreadableFontState = (bytesPerCode: number): FontCodeReader => ({
  text: () => undefined,
  width: () => undefined,
  declared: () => undefined,
  codesOf: (bytes) => readFixedWidthCodes(bytes, bytesPerCode),
  isSingleByte: bytesPerCode === 1,
  read: "not-ours",
});

/** The codes of a FIXED-width string: one byte (simple font) or two (isComposite in `Identity` or `UCS2`).
 *  A byte left over at the end of the string still counts as a code: the NUMBER of glyphs follows the painted bytes,
 *  even on a malformed file. */
function readFixedWidthCodes(bytes: Uint8Array, bytesPerCode: number): number[] {
  const codes: number[] = [];
  for (let offset = 0; offset < bytes.length; offset += bytesPerCode) {
    let code = 0;
    for (let index = 0; index < bytesPerCode && offset + index < bytes.length; index += 1)
      code = code * 256 + (bytes[offset + index] as number);
    codes.push(code);
  }
  return codes;
}

/** Before any `Tf`, and for an unreadable font: one byte per code, for lack of better. */
export const DEFAULT_FONT_CODE_READER: FontCodeReader = createUnreadableFontState(1);

/** What a page shares with the others: the fonts already read, and the `/ToUnicode` tables already read.
 *  🔴 BOTH ARE AT DOCUMENT SCALE: held per font DICTIONARY, five hundred fonts naming the same small `/ToUnicode` object
 *  would hold five hundred tables of 65 536 entries — gigabytes for a file of a few kilobytes, whose budget sees only
 *  the bytes of the one object. A table is read per OBJECT, and once. */
export interface GlyphMemo {
  readonly fonts: Map<PdfDictionary, FontCodeReader>;
  readonly cmaps: FontTextMemo;
  /** The entries of the font tables kept so far, ALL fonts together (`MAX_FONT_TABLE_ENTRIES_PER_DOCUMENT`). */
  readonly tables: TableBudget;
}

/** An empty memo: one per DOCUMENT, so the font-table budget is the document's. */
export const createGlyphMemo = (): GlyphMemo => ({ fonts: new Map(), cmaps: new Map(), tables: { entries: 0 } });

/** The functions of a font, built once per font dictionary. */
export function buildFontCodeReader(
  doc: PdfObjectsDocument,
  declared: PdfDictionary | undefined,
  memo: GlyphMemo,
): FontCodeReader {
  // No font under this name: the default one (see `FALLBACK_FONT`).
  const font = declared ?? FALLBACK_FONT;
  const known = memo.fonts.get(font);
  if (known !== undefined) return known;

  // 🔴 WHAT WE CANNOT READ, AND SAY SO INSTEAD OF ABSTAINING. A Type0 whose `/Encoding` is a PREDEFINED CMap
  // (`UniCNS-UCS2-H`, `90ms-RKSJ-H`…) asks for two things we do not have: the code → CID table of that CMap, and its
  // split into bytes, which is not uniformly two for all of them (§9.7.5, §9.7.6.2). Reading such codes as if they
  // were ours invented characters ("Ể Ệ ƯƠ" for an English title), so their glyphs are said to be unread
  // (`read: "not-ours"`). `Identity-H`/`Identity-V` stay ours: the code IS the CID, and that is the encoding of
  // most Type0 fonts.
  const isComposite = readName(doc.resolve(font.get("Subtype"))) === "Type0";
  const encoding = isComposite ? readName(doc.resolve(font.get("Encoding"))) : undefined;
  // `Identity-H/V`: the code IS the CID. A `UniXXX-{UCS2,UTF16}-[HV]`: the code IS the Unicode code point,
  // so its TEXT is read (`pdf-fonts/predefined-cmaps.ts`) even if its advance needs the CID and abstains.
  const codeForm = encoding === undefined ? undefined : findUnicodeCodeForm(encoding);
  const isUnreadableComposite = isComposite && encoding?.startsWith("Identity") !== true && codeForm === undefined;
  const state = isUnreadableComposite
    ? createUnreadableFontState(2)
    : readFontState(doc, font, memo, { codeForm, isComposite, isDefaultFont: declared === undefined });
  memo.fonts.set(font, state);
  return state;
}

/** The functions of a font we can read, or `DEFAULT_FONT_CODE_READER` when its tables throw; a refusal of the document propagates. */
function readFontState(
  doc: PdfObjectsDocument,
  font: PdfDictionary,
  memo: GlyphMemo,
  shape: {
    readonly codeForm: ReturnType<typeof findUnicodeCodeForm>;
    readonly isComposite: boolean;
    readonly isDefaultFont: boolean;
  },
): FontCodeReader {
  const { codeForm, isComposite, isDefaultFont } = shape;
  try {
    return {
      text: readFontText(doc, font, memo.cmaps, memo.tables),
      declared: readFontDeclaredText(doc, font, memo.cmaps, memo.tables),
      width: readFontWidths(doc, font, memo.tables),
      // A `UTF16` cuts its codes itself: two bytes, four for a surrogate pair.
      codesOf: (bytes) => readStringCodes(bytes, codeForm, isComposite),
      isSingleByte: !isComposite,
      read: isDefaultFont ? "default-font" : "ours",
    };
  } catch (error) {
    // A refusal of the document (budget exhausted, unreadable stream) stays a refusal: we do not turn it into an abstention.
    if (error instanceof PdfObjectsRefusal) throw error;
    // A font we cannot read does not fail the page, and gets NO stand-in table: its glyphs carry
    // `read: "not-ours"`, neither text nor advance, and the page says its words are missing when the filter of the published text would have kept them
    // (`glyph-positions.ts#isUnreadFontKept`).
    return DEFAULT_FONT_CODE_READER;
  }
}

/** The codes of a painted string: a `UTF16` CMap cuts its own codes, any other font has a fixed width. */
function readStringCodes(
  bytes: Uint8Array,
  codeForm: ReturnType<typeof findUnicodeCodeForm>,
  isComposite: boolean,
): number[] {
  if (codeForm === "utf16") return splitUnicodeCodes(bytes, "utf16");
  return readFixedWidthCodes(bytes, isComposite ? 2 : 1);
}

/** What a page has already painted and unrolled, so that the ceilings apply to the PAGE and not to one operator. */
export interface GlyphBudget {
  /** Glyphs decoded so far on the page; never more than `MAX_FILTERED_GLYPHS`. */
  painted: number;
  /** Set once a glyph past `MAX_FILTERED_GLYPHS` was met (and not decoded): the page's text is cut. */
  cut: boolean;
  /** Form XObjects expanded so far (`MAX_FORM_CALLS_PER_PAGE`). */
  forms: number;
}

/** Counts one more form expansion on the page, and refuses the page past the ceiling. */
export function chargeFormCall(budget: Pick<GlyphBudget, "forms">): void {
  budget.forms += 1;
  if (budget.forms > MAX_FORM_CALLS_PER_PAGE) throw new PdfObjectsRefusal("forms-too-many");
}

const isHighSurrogate = (text: string | undefined): boolean =>
  text?.length === 1 && text.charCodeAt(0) >= 0xd800 && text.charCodeAt(0) <= 0xdbff;
const isLowSurrogate = (text: string | undefined): boolean =>
  text?.length === 1 && text.charCodeAt(0) >= 0xdc00 && text.charCodeAt(0) <= 0xdfff;

/** The glyphs of a painted string, cut according to the font's code width.
 *  🔴 THE PAIRING OF SURROGATE HALVES IS DONE HERE, because this is the only place that sees the SEQUENCE of painted
 *  codes. A producer may write the UTF-16 units as CIDs, so an emoji takes two neighbouring codes whose CMap each
 *  declares one half. `pdf-fonts/to-unicode.ts` refuses them one by one, rightly,
 *  and keeps what it declared (`state.declared`): two halves THAT FOLLOW EACH OTHER and complete each other
 *  spell a real character, which is returned on the FIRST of the two glyphs.
 *  What we do NOT pair, and each has its test: a high half followed by something else, a low half that
 *  comes first, and two halves separated by the end of a text operator — there, nothing says they are
 *  the same letters, and pairing would invent a character. */
export function appendStringGlyphs(
  bytes: Uint8Array,
  state: FontCodeReader,
  into: DecodedGlyph[],
  budget: GlyphBudget,
): void {
  // 🔴 THE PAGE'S GLYPH BOUND, HELD WHERE THE GLYPHS ARE MADE: one object per painted code, and a painted string is ONE
  // content node whatever its length (a 70 KB bomb of `(AAAA…) Tj` paints sixty million codes). Only the codes the page
  // may still paint are decoded, plus two: the one that says the page is cut, and the neighbour a surrogate half pairs
  // with (`MAX_CODE_BYTES` each, so a pair split by the prefix lies past both).
  const room = MAX_FILTERED_GLYPHS - budget.painted;
  const prefixLength = (Math.max(room, 0) + 2) * MAX_CODE_BYTES;
  const codes = state.codesOf(bytes.length > prefixLength ? bytes.subarray(0, prefixLength) : bytes);

  for (const [index, code] of codes.entries()) {
    if (budget.painted >= MAX_FILTERED_GLYPHS) {
      budget.cut = true;
      return;
    }
    budget.painted += 1;
    let unicode = state.text(code);
    if (unicode === "") {
      const ownHalf = state.declared(code);
      const next = codes[index + 1];
      const nextHalf = next === undefined ? undefined : state.declared(next);
      // A high half FOLLOWED by a low one, in the same painting: the two spell a character.
      if (isHighSurrogate(ownHalf) && isLowSurrogate(nextHalf)) unicode = `${ownHalf as string}${nextHalf as string}`;
    }
    into.push({
      unicode,
      width: state.width(code),
      // §9.3.3: the word space applies only to code 32 of a one-byte font.
      isSpace: state.isSingleByte && code === 32,
      read: state.read,
    });
  }
}

/** The widest code a font reads: four bytes, a UTF-16 surrogate pair (`splitUnicodeCodes`); every other form reads one
 *  or two. */
const MAX_CODE_BYTES = 4;

/** A text operator of a page: the glyphs it paints, in stream order. */
export type ShownGlyphs = readonly DecodedGlyph[];

/** What `walkContentStream` shares across a page's streams: the document, the output, the memo and the page's glyph budget. */
interface PageWalk {
  readonly doc: PdfObjectsDocument;
  readonly into: ShownGlyphs[];
  readonly memo: GlyphMemo;
  readonly budget: GlyphBudget;
}

/** `q` saves the state (up to the depth ceiling), `Q` restores the last one saved; returns the state in force. */
function applyGraphicsStateOperator(op: string, state: FontCodeReader, saved: FontCodeReader[]): FontCodeReader {
  if (op === "q") {
    if (saved.length < GRAPHICS_STATE_MAX_DEPTH) saved.push(state);
    return state;
  }
  return saved.pop() ?? state;
}

/** The glyphs one show operator paints, or `undefined` when the operator shows nothing. */
function readShownGlyphs(
  op: string,
  operands: readonly PdfValue[],
  state: FontCodeReader,
  budget: GlyphBudget,
): DecodedGlyph[] | undefined {
  const glyphs: DecodedGlyph[] = [];
  if (op === "Tj" || op === "'" || op === '"') {
    const shown = operands[operands.length - 1];
    if (shown?.kind === "string") appendStringGlyphs(shown.bytes, state, glyphs, budget);
    return glyphs;
  }
  if (op === "TJ") {
    const array = operands[0];
    if (array?.kind !== "array") return glyphs;
    for (const item of array.items) if (item.kind === "string") appendStringGlyphs(item.bytes, state, glyphs, budget);
    return glyphs;
  }
  return undefined;
}

/** The state a `Tf` selects: the named font of the resources, or the default when it names none. */
function selectFontState(
  pageWalk: PageWalk,
  fonts: PdfDictionary | undefined,
  operands: readonly PdfValue[],
): FontCodeReader {
  const name = readName(operands[0]);
  return buildFontCodeReader(
    pageWalk.doc,
    name === undefined ? undefined : pageWalk.doc.resolveDictionary(fonts?.get(name)),
    pageWalk.memo,
  );
}

/** A `Do` of a Form XObject: its own stream, walked one level deeper. Anything else is ignored. */
function walkForm(
  pageWalk: PageWalk,
  operands: readonly PdfValue[],
  scope: { readonly resources: PdfDictionary | undefined; readonly xobjects: PdfDictionary | undefined },
  depth: number,
  state: FontCodeReader,
): void {
  const { doc } = pageWalk;
  const { resources, xobjects } = scope;
  const name = readName(operands[0]);
  // An XObject we cannot read is not walked: the operator reader counts it as an unread XObject (`pdf-ops-ours.ts`,
  // `UNREADABLE_XOBJECT_OPERATOR`).

  const target = name === undefined ? undefined : readOptionalPart(() => doc.resolve(xobjects?.get(name)));
  if (target?.kind !== "stream" || readName(doc.resolve(target.dictionary.get("Subtype"))) !== "Form") return;
  // §8.10.1: the form carries its own resources, or the page's when it declares none.
  const own = doc.resolveDictionary(target.dictionary.get("Resources")) ?? resources;
  chargeFormCall(pageWalk.budget);
  walkContentStream(pageWalk, parsedFormOf(doc, target), own, depth + 1, state);
}

/** The text operators of a stream, in order, form XObjects unrolled where they are painted (§8.10.1). */
function walkContentStream(
  pageWalk: PageWalk,
  ops: readonly ContentOperator[],
  resources: PdfDictionary | undefined,
  depth: number,
  inherited: FontCodeReader,
): void {
  const fonts = pageWalk.doc.resolveDictionary(resources?.get("Font"));
  const xobjects = pageWalk.doc.resolveDictionary(resources?.get("XObject"));
  let state = inherited;
  const saved: FontCodeReader[] = [];

  for (const { operator, operands } of ops) {
    if (operator === "q" || operator === "Q") {
      state = applyGraphicsStateOperator(operator, state, saved);
      continue;
    }
    if (operator === "Tf") {
      state = selectFontState(pageWalk, fonts, operands);
      continue;
    }
    const glyphs = readShownGlyphs(operator, operands, state, pageWalk.budget);
    if (glyphs !== undefined) {
      pageWalk.into.push(glyphs);
      continue;
    }
    if (operator === "Do" && depth < MAX_FORM_DEPTH)
      walkForm(pageWalk, operands, { resources, xobjects }, depth, state);
  }
}

/** The glyphs of a document, ONE PAGE AT A TIME. */
export interface GlyphSource {
  /** How many pages the document carries. None is read to say it. */
  readonly pageCount: number;
  /** THE open document, shared: the Symbol verdict (`pdf-symbol-page.ts`) reads its font dictionaries. Only
   *  one opening per document — reopening it would cost the whole parse a second time. */
  readonly document: PdfObjectsDocument;
  /** The text operators of the page at index `index`, read at the call.
   *  Throws what our reader throws (`PdfObjectsRefusal`): the caller has no other reading to fall back on. */
  glyphsOfPage(index: number): readonly ShownGlyphs[];
  /** What every page of this document shares: its fonts, its CMaps and the count of table entries kept (a DOCUMENT budget). */
  readonly memo: GlyphMemo;
  /** The entries of the font tables this document has made us keep so far (what `MAX_FONT_TABLE_ENTRIES_PER_DOCUMENT` bounds). */
  tableEntries(): number;
}

/** Opens a document for its glyphs, WITHOUT reading a single page.
 *  Throws what our reader throws if the structure itself cannot be read. */
export function openGlyphSource(bytes: Uint8Array): GlyphSource {
  const doc = openPdfObjects(bytes);
  const pages = doc.readPages();
  const memo = createGlyphMemo();

  return {
    pageCount: pages.length,
    document: doc,
    memo,
    tableEntries: () => memo.tables.entries,
    glyphsOfPage: (index) => {
      const page = pages[index];
      if (page === undefined) throw new PdfObjectsRefusal("page-missing");
      const into: ShownGlyphs[] = [];
      walkContentStream(
        { doc, into, memo, budget: { painted: 0, cut: false, forms: 0 } },
        readContentOperators(pageContentOf(doc, page)),
        page.resources,
        0,
        DEFAULT_FONT_CODE_READER,
      );
      return into;
    },
  };
}
