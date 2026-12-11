// 🔴 TEST ORACLE, FROZEN: the page walk of `pdf-glyph-source.ts` as released in 1.0.1, which walked every operator of a
// form at each call. `pdf-form-calls-equivalence.test.ts` compares the reader of today with it; it is never imported by
// the package and never edited, except to follow a renamed import.

import { readContentOperators, type ContentOperator } from "./pdf-objects/content";
import { openPdfObjects } from "./pdf-objects/document";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfValue } from "./pdf-objects/objects";
import { readOptionalPart, PdfObjectsRefusal } from "./pdf-objects/refusal";
import { GRAPHICS_STATE_MAX_DEPTH } from "./pdf-ops";
import { pageContentOf, parsedFormOf } from "./pdf-page-content";
import {
  appendStringGlyphs,
  buildFontCodeReader,
  chargeFormCall,
  createGlyphMemo,
  DEFAULT_FONT_CODE_READER,
  type DecodedGlyph,
  type FontCodeReader,
  type GlyphBudget,
  type GlyphMemo,
  type ShownGlyphs,
} from "./pdf-glyph-source";

const MAX_FORM_DEPTH = 8;

const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

interface PageWalk {
  readonly doc: PdfObjectsDocument;
  readonly into: ShownGlyphs[];
  readonly memo: GlyphMemo;
  readonly budget: GlyphBudget;
}

function applyGraphicsStateOperator(op: string, state: FontCodeReader, saved: FontCodeReader[]): FontCodeReader {
  if (op === "q") {
    if (saved.length < GRAPHICS_STATE_MAX_DEPTH) saved.push(state);
    return state;
  }
  return saved.pop() ?? state;
}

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
  const target = name === undefined ? undefined : readOptionalPart(() => doc.resolve(xobjects?.get(name)));
  if (target?.kind !== "stream" || readName(doc.resolve(target.dictionary.get("Subtype"))) !== "Form") return;
  const own = doc.resolveDictionary(target.dictionary.get("Resources")) ?? resources;
  chargeFormCall(pageWalk.budget);
  walkContentStream(pageWalk, parsedFormOf(doc, target), own, depth + 1, state);
}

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

/** The glyphs of page `index` of `bytes`, as 1.0.1 read them. */
export function oracleGlyphsOfPage(bytes: Uint8Array, index: number): readonly ShownGlyphs[] {
  const doc = openPdfObjects(bytes);
  const page = doc.readPages()[index];
  if (page === undefined) throw new PdfObjectsRefusal("page-missing");
  const into: ShownGlyphs[] = [];
  walkContentStream(
    { doc, into, memo: createGlyphMemo(), budget: { painted: 0, cut: false, forms: 0, document: { painted: 0 } } },
    readContentOperators(pageContentOf(doc, page)),
    page.resources,
    0,
    DEFAULT_FONT_CODE_READER,
  );
  return into;
}
