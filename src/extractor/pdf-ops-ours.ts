/** The operator stream of a page, read from OUR content stream (ISO 32000-1 §7.8.2) and our dictionary, as named
 *  operations in the shape `pdf-ops.ts` describes: the operator names and the argument shapes the walkers read.
 *  Decides: which operator a content operator becomes; that `Tf` names its font by OUR key, `scope + separator + resource
 *  name` (the key `pdf-font-bridge.ts` uses); that a text-showing operator carries OUR glyphs (`appendStringGlyphs`, the
 *  reader of `pdf-glyph-source.ts`, with the font state of `q`/`Q`); that `'` and `"` are read as §9.4.3 defines them (a
 *  move to the next line, then the string shown); that a form XObject is inlined between `paintFormXObjectBegin` and `paintFormXObjectEnd`,
 *  with its own resources or those of the form that draws it, to a depth of `MAX_FORM_DEPTH`; that an optional-content
 *  operand is the group `buildLayerConfig` reads; that a path is built by `PathBuilder`.
 *  🔴 LIMITS, written: (1) the vertical advance is not computed: the glyphs of a vertically written font are only marked
 *  (`vmetric`, see `verticalGlyphs`) and the position reader refuses them; (2) the images are not decoded here:
 *  `paintImageXObject` carries the resource name, and our image readers (`pdf-images.ts` and the decoders) read the picture; (3) a colour in another space than
 *  the device ones is not converted (`fillColourOf`).
 *  NOT here: what the operators mean (`glyph-positions.ts`, `tables/detect/page-walk.ts`), the fonts (`pdf-font-*.ts`). */

import type { PdfObjectsDocument, PdfPageEntry } from "./pdf-objects/document";
import { HEAP_BYTES_PER_NODE, MAX_CONTENT_OPERATORS } from "./pdf-objects/bounds";
import { readContentOperators, type ContentOperator } from "./pdf-objects/content";
import { readResourcePart, PdfObjectsRefusal } from "./pdf-objects/refusal";
import { pageContentOf } from "./pdf-page-content";
import {
  compileProgram,
  createSilentCalls,
  formProgramOf,
  priceOfOperator,
  walkProgram,
  type CompiledOperator,
  type FormProgram,
  type SilentCalls,
} from "./pdf-form-program";
import { formatReferenceKey, type PdfDictionary, type PdfStream, type PdfValue } from "./pdf-objects/objects";
import { childScopeOf, SCOPE_SEPARATOR } from "./pdf-font-bridge";
import { formatCmykHex, formatGreyHex, formatRgbHex } from "./pdf-colour-ours";
import {
  chargeFormCall,
  appendStringGlyphs,
  createGlyphMemo,
  buildFontCodeReader,
  DEFAULT_FONT_CODE_READER,
  type GlyphBudget,
  type GlyphMemo,
  type DecodedGlyph,
  type FontCodeReader,
} from "./pdf-glyph-source";
import { PathBuilder, PATH_OPERATORS } from "./pdf-paths-ours";
import { GRAPHICS_STATE_MAX_DEPTH, type PdfOperator, type PdfPathOperand } from "./pdf-ops";
import type { Matrix2D } from "doc-ir/internal";

/** A form nested deeper than this is not inlined: its operators are not read. Same value as `pdf-font-bridge.ts` and
 *  `pdf-glyph-source.ts`, so the three readings of forms stay identical. */
const MAX_FORM_DEPTH = 8;

/** The content operators that carry their operands through, one to one with their operation name. */
const DIRECTLY_MAPPED_OPERATORS: Readonly<Record<string, string>> = {
  q: "save",
  Q: "restore",
  BT: "beginText",
  ET: "endText",
  TL: "setLeading",
  Tc: "setCharSpacing",
  Tw: "setWordSpacing",
  Tz: "setHScale",
  Ts: "setTextRise",
  Tr: "setTextRenderingMode",
  Td: "moveText",
  TD: "setLeadingMoveText",
  "T*": "nextLine",
  sh: "paintShading",
};

/** The value of a number operand; `undefined` for anything else. */
const readNumber = (value: PdfValue | undefined): number | undefined =>
  value?.kind === "number" ? value.value : undefined;

/** The value of a name operand; `undefined` for anything else. */
const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

/** A matrix of six numbers, the form pdf-ops reads (`Matrix2D` after `transform` and `setTextMatrix`). */
const createMatrix = (values: readonly number[]): Matrix2D => ({
  a: values[0]!,
  b: values[1]!,
  c: values[2]!,
  d: values[3]!,
  e: values[4]!,
  f: values[5]!,
});

/** The key of a resource in a scope: the page's scope is empty, a form's scope is `form:<name>` (nested with `/`). */
const resourceKeyOf = (scope: string, name: string): string => `${scope}${SCOPE_SEPARATOR}${name}`;

/** What one page's reading shares: the fonts and tables read so far, the glyph budget of the page, and the `Do` found
 *  to do nothing — apart for the streams nested at `MAX_FORM_DEPTH`, where a form does nothing either. */
interface PageContext {
  readonly doc: PdfObjectsDocument;
  readonly memo: GlyphMemo;
  readonly budget: GlyphBudget;
  readonly silent: { readonly shallow: SilentCalls; readonly deep: SilentCalls };
}

/** The font a stream shows with: its glyph reader, and whether it writes vertically. */
interface TextFont {
  readonly state: FontCodeReader;
  readonly vertical: boolean;
}

/** The font of a stream, saved and restored with `q`/`Q` (§8.4.1, Table 52: the font is part of it). */
interface FontStack {
  font: TextFont;
  readonly saved: TextFont[];
}

/** A Type0 font written vertically (§9.7.4.2): its encoding is `Identity-V` or a predefined `…-V` CMap. Read from the
 *  dictionary, so it holds even where our glyph reader gives up on the font. Written limit: an embedded CMap whose
 *  `/WMode` is 1 (§9.7.5.3) is NOT seen here. */
function isVerticalFont(doc: PdfObjectsDocument, dict: PdfDictionary | undefined): boolean {
  if (dict === undefined || readName(doc.resolve(dict.get("Subtype"))) !== "Type0") return false;
  return /-V$/.test(readName(doc.resolve(dict.get("Encoding"))) ?? "");
}

/** Glyphs of a vertical font are marked: the position reader refuses them (`glyph-positions.ts`, a vertical advance is
 *  not computed), so the page is not read as if the writing were horizontal. */
const verticalGlyphs = (glyphs: readonly DecodedGlyph[]): DecodedGlyph[] =>
  glyphs.map((glyph) => ({ ...glyph, vmetric: true }) as DecodedGlyph);

/** One content stream being read: a page's or a form's, with its resources, its scope and its saved states. */
interface StreamFrame {
  /** What the stream does: a page's compiled at each reading, a form's once for the document (`formProgramOf`). */
  readonly program: FormProgram<OpsStep>;
  readonly resources: PdfDictionary | undefined;
  readonly scope: string;
  readonly depth: number;
  readonly text: FontStack;
  /** The NON-STROKING colour space `cs` set, as its number of components when we can convert it — see
   *  `countSpaceComponents`. `undefined` means « a space we do not convert », and then `sc`/`scn` stay unknown. Saved and
   *  restored by `q`/`Q` like the font, and a form starts from its caller's (§8.10.1). */
  readonly fill: { components: number | undefined; saved: (number | undefined)[] };
}

/** The operator stream of one page. A page with no content has no operator. */
export function readPageOperators(
  doc: PdfObjectsDocument,
  page: PdfPageEntry,
  memo: GlyphMemo = createGlyphMemo(),
): PdfOperator[] {
  const out: PdfOperator[] = [];
  const bytes = pageContentOf(doc, page);
  const context: PageContext = {
    doc,
    memo,
    budget: { painted: 0, cut: false, forms: 0, document: memo.glyphs },
    silent: { shallow: createSilentCalls(), deep: createSilentCalls() },
  };
  emitContentStream(
    context,
    {
      program: compileProgram(readContentOperators(bytes), createOpsCompiler()),
      resources: page.resources,
      scope: "",
      depth: 0,
      text: { font: { state: DEFAULT_FONT_CODE_READER, vertical: false }, saved: [] },
      fill: { components: undefined, saved: [] },
    },
    out,
  );
  if (context.budget.cut) out.push({ operator: GLYPHS_CUT_OPERATOR, operands: [] });
  return out;
}

/** The operator that closes a page whose glyphs past `MAX_FILTERED_GLYPHS` were cut (`appendStringGlyphs`): it paints
 *  nothing, and every text-showing operator after the cut carries no glyph. */
export const GLYPHS_CUT_OPERATOR = "glyphsCut";

/** What an operator of a stream becomes for this reader: an operator to emit, or a painted path, built once. */
type OpsStep = { readonly operator: ContentOperator } | { readonly path: PdfPathOperand };

/** The kind of a form's program for this reader, in the document's cache. */
const OPS_PROGRAM = Symbol("form program of the operator reader");

/** The program of one stream for this reader. A path is built ONCE: a stream's path builder starts empty and is fed
 *  only that stream's path operators, so what it paints does not depend on who draws the form. The operators that emit
 *  nothing whatever the state (`emitsWhateverTheState`), and the path operators that paint nothing, are dropped. */
function createOpsCompiler(): (operator: ContentOperator) => CompiledOperator<OpsStep> {
  const builder = new PathBuilder();
  return (operator) => {
    if (PATH_OPERATORS.has(operator.operator)) {
      const painted = builder.feed(operator.operator, operator.operands);
      return painted === undefined ? undefined : { step: { path: painted } };
    }
    if (operator.operator === "Do") {
      const name = readName(operator.operands[0]);
      return name === undefined ? undefined : { call: name };
    }
    return emitsWhateverTheState(operator) ? { step: { operator } } : undefined;
  };
}

/** The operators `emitOperator` emits whatever their operands and the state. */
const ALWAYS_EMITTED = new Set(["Tj", "'", '"', "TJ", "EMC", "BDC", "BMC", "gs", "cs", "sc", "scn"]);

/** The device colour operators and their number of operands (`readDeviceFillColour`). */
const DEVICE_COLOUR_OPERANDS: Readonly<Record<string, number>> = { g: 1, rg: 3, k: 4 };

/** Whether `emitOperator` emits something for this operator. Read from its operands only: an operator for which this
 *  is false does nothing in any state (`q` and `Q`, the only ones that change it, always emit), and is never walked.
 *  Mirrors `emitOperator`: `pdf-form-calls-equivalence.test.ts` compares every output with the walk of every operator. */
function emitsWhateverTheState({ operator, operands }: ContentOperator): boolean {
  const allNumbers = operands.every((value) => value.kind === "number");
  if (operator === "cm" || operator === "Tm") return allNumbers && operands.length === 6;
  if (operator === "Tf") return readName(operands[0]) !== undefined && readNumber(operands[1]) !== undefined;
  // `Object.hasOwn`, never a bare lookup: the operator comes from the FILE (see `emitOperator`).
  if (Object.hasOwn(DEVICE_COLOUR_OPERANDS, operator))
    return allNumbers && operands.length === DEVICE_COLOUR_OPERANDS[operator];
  return ALWAYS_EMITTED.has(operator) || Object.hasOwn(DIRECTLY_MAPPED_OPERATORS, operator);
}

/** What a step retains in the cache: an operator's price, or the nodes of a painted path, its chords included. */
function priceOfStep(step: OpsStep): number {
  if ("operator" in step) return priceOfOperator(step.operator);
  const points = [...step.path.subpaths, ...(step.path.outlines ?? [])].reduce((sum, part) => sum + part.length, 0);
  return (points * 3 + 8) * HEAP_BYTES_PER_NODE;
}

/** Reads one content stream into `out`, inlining the forms it draws. */
function emitContentStream(context: PageContext, frame: StreamFrame, out: PdfOperator[]): void {
  walkProgram(frame.program, {
    // The ceiling holds while the forms unroll, not after: a form drawn many times would otherwise be allocated in full first.
    // The `glyphsCut` marker a cut page ends with may add one operator past it: one, never more.
    before: () => {
      if (out.length >= MAX_CONTENT_OPERATORS) throw new PdfObjectsRefusal("content-too-long");
    },
    // A path painted once is given to each call as its own copy: no two operators share an object.
    step: (step) => {
      if ("path" in step) out.push({ operator: "constructPath", operands: structuredClone(step.path) });
      else emitOperator(context, frame, step.operator, out);
    },
    // The dictionary each `Do` of `emitXObject` resolves first: resolved here where the first `Do` stands.
    scope: () => {
      const xobjects = context.doc.resolveDictionary(frame.resources?.get("XObject"));
      const silent = frame.depth >= MAX_FORM_DEPTH ? context.silent.deep : context.silent.shallow;
      return xobjects === undefined ? undefined : silent.scopeOf(xobjects);
    },
    // Every `Do` that does something emits at least one operator (a form's begin, an image, the unreadable marker).
    call: (name) => {
      const before = out.length;
      emitXObject(context, frame, name, out);
      return out.length !== before;
    },
  });
}

/** `cs`, then `sc`/`scn`: the non-stroking colour, read in the space the stream NAMED. True when the operator was one
 *  of those three. A space we cannot convert, or an operand count that does not match it, leaves the colour UNKNOWN —
 *  `pdf-source.ts` then answers « I do not know » rather than keeping a colour the document never asked for. */
function emitFillSpaceOperator(
  context: PageContext,
  frame: StreamFrame,
  op: string,
  operands: readonly PdfValue[],
  out: PdfOperator[],
): boolean {
  if (op === "cs") {
    frame.fill.components = countSpaceComponents(context.doc, frame, readName(operands[0]));
    // §8.6.8: setting the space resets the colour to the space's initial value — black for the three device spaces.
    out.push(
      frame.fill.components === undefined
        ? { operator: "setFillColourUnknown", operands: null }
        : { operator: "setFillRGBColor", operands: ["#000000"] },
    );
    return true;
  }
  if (op !== "sc" && op !== "scn") return false;
  // Read HERE and not taken from the caller: the operands are mapped only for the three operators that need them.
  const values = operands.map(readNumber);
  const inSpace = values.every((value): value is number => value !== undefined)
    ? convertColourInSpace(frame.fill.components, values)
    : undefined;
  out.push(
    inSpace === undefined
      ? { operator: "setFillColourUnknown", operands: null }
      : { operator: "setFillRGBColor", operands: [inSpace] },
  );
  return true;
}

/** One operator that is not a path operator. Operators outside the table are dropped: no walker reads them. */
function emitOperator(
  context: PageContext,
  frame: StreamFrame,
  contentOperator: ContentOperator,
  out: PdfOperator[],
): void {
  const { operator, operands } = contentOperator;
  const numbers = operands.map(readNumber);
  const allNumbers = numbers.every((value): value is number => value !== undefined);
  trackSavedFont(frame, operator);
  if (emitMatrixOperator(operator, numbers, allNumbers, out)) return;
  if (emitTextOperator(context, frame, operator, operands, out)) return;
  if (emitMarkedContentOrXObjectOperator(context, frame, operator, operands, out)) return;
  if (operator === "gs") {
    out.push({ operator: "setGState", operands: [readExtGStateEntries(context.doc, frame, readName(operands[0]))] });
    return;
  }
  const colour = readDeviceFillColour(operator, numbers, allNumbers);
  if (colour !== undefined) {
    out.push({ operator: "setFillRGBColor", operands: [colour] });
    return;
  }
  // 🔴 A FILL COLOUR WE DO NOT CONVERT IS SAID OUT LOUD. `sc`, `scn` and `cs` set the fill colour in a
  // space we do not read (a separation, an indexed or ICC space, a pattern): converting it is the limit written at the
  // top of this file. Silence would be worse than the limit — the reader of the stream would keep the LAST colour it
  // understood, and a stencil (`/ImageMask`, painted with the fill colour) would be published in a colour the document
  // never asked for. This marker lets `pdf-source.ts` answer « I do not know » and count the picture instead.
  if (emitFillSpaceOperator(context, frame, operator, operands, out)) return;
  // `Object.hasOwn`, never a bare lookup: the operator comes from the FILE, and `toString` or `__proto__` would
  // otherwise find something on `Object.prototype` (the same guard as `./pdf-objects/content.ts#readBareWordValue`).
  if (!Object.hasOwn(DIRECTLY_MAPPED_OPERATORS, operator)) return;
  const mapped = DIRECTLY_MAPPED_OPERATORS[operator];
  if (mapped !== undefined) out.push({ operator: mapped, operands: allNumbers ? numbers : operands.map(toPlainValue) });
}

/** The entries of the named graphics state parameter dictionary (§8.4.5), as `[[key, value], ...]` for `gs`. Only the
 *  fill opacity `ca` is carried (the table detector reads nothing else); a missing resource or a non-number gives no entry. */
function readExtGStateEntries(doc: PdfObjectsDocument, frame: StreamFrame, name: string | undefined): unknown[] {
  if (name === undefined) return [];
  const states = doc.resolveDictionary(frame.resources?.get("ExtGState"));
  const state = doc.resolveDictionary(states?.get(name));
  const alpha = readNumber(doc.resolve(state?.get("ca")));
  return alpha === undefined ? [] : [["ca", alpha]];
}

/** The non-stroking colour SPACE follows the very same stack as the font: `q` saves it, `Q` restores it (§8.4.2). */
const trackSavedFillSpace = (frame: StreamFrame, op: string): void => {
  if (op === "q" && frame.fill.saved.length < GRAPHICS_STATE_MAX_DEPTH) frame.fill.saved.push(frame.fill.components);
  else if (op === "Q" && frame.fill.saved.length > 0) frame.fill.components = frame.fill.saved.pop();
};

/** `q` saves the text state's font, `Q` restores it; both go on to the table like any other operator. */
function trackSavedFont(frame: StreamFrame, op: string): void {
  trackSavedFillSpace(frame, op);
  if (op === "q" && frame.text.saved.length < GRAPHICS_STATE_MAX_DEPTH) frame.text.saved.push(frame.text.font);
  if (op !== "Q") return;
  const restored = frame.text.saved.pop();
  if (restored !== undefined) frame.text.font = restored;
}

/** `cm` and `Tm` with their six numbers. Returns whether the operator was handled. */
function emitMatrixOperator(
  op: string,
  numbers: readonly (number | undefined)[],
  allNumbers: boolean,
  out: PdfOperator[],
): boolean {
  if (!allNumbers || numbers.length !== 6) return false;
  if (op === "cm") {
    out.push({ operator: "transform", operands: createMatrix(numbers as number[]) });
    return true;
  }
  if (op === "Tm") {
    out.push({ operator: "setTextMatrix", operands: createMatrix(numbers as number[]) });
    return true;
  }
  return false;
}

/** `aw ac string "` (§9.4.3): the word and character spacing are set, then the line moves, then the string is shown. */
function emitDoubleQuoteShowText(
  context: PageContext,
  frame: StreamFrame,
  operands: readonly PdfValue[],
  out: PdfOperator[],
): void {
  const aw = readNumber(operands[0]);
  const ac = readNumber(operands[1]);
  if (aw !== undefined) out.push({ operator: "setWordSpacing", operands: [aw] });
  if (ac !== undefined) out.push({ operator: "setCharSpacing", operands: [ac] });
  out.push({ operator: "nextLine", operands: [] });
  emitShowText(context, frame, operands, out);
}

/** The font and text-showing operators (`Tf`, `Tj`, `'`, `"`, `TJ`). Returns whether the operator was handled. */
function emitTextOperator(
  context: PageContext,
  frame: StreamFrame,
  op: string,
  operands: readonly PdfValue[],
  out: PdfOperator[],
): boolean {
  switch (op) {
    case "Tf":
      emitSetFont(context, frame, operands, out);
      return true;
    case "Tj":
      emitShowText(context, frame, operands, out);
      return true;
    case "'":
      out.push({ operator: "nextLine", operands: [] });
      emitShowText(context, frame, operands, out);
      return true;
    case '"':
      emitDoubleQuoteShowText(context, frame, operands, out);
      return true;
    case "TJ":
      emitShowSpacedText(context, frame, operands, out);
      return true;
    default:
      return false;
  }
}

/** The marked-content and `Do` operators. Returns whether the operator was handled. */
function emitMarkedContentOrXObjectOperator(
  context: PageContext,
  frame: StreamFrame,
  op: string,
  operands: readonly PdfValue[],
  out: PdfOperator[],
): boolean {
  switch (op) {
    case "EMC":
      out.push({ operator: "endMarkedContent", operands: [] });
      return true;
    case "BDC":
    case "BMC":
      emitMarkedContent(context, frame, op, operands, out);
      return true;
    case "Do":
      emitXObject(context, frame, readName(operands[0]), out);
      return true;
    default:
      return false;
  }
}

/** `Tf /name size`: the font of this resource becomes the text state's, and the operator names it by our key. */
function emitSetFont(
  context: PageContext,
  frame: StreamFrame,
  operands: readonly PdfValue[],
  out: PdfOperator[],
): void {
  const name = readName(operands[0]);
  const size = readNumber(operands[1]);
  if (name === undefined || size === undefined) return;
  const fonts = context.doc.resolveDictionary(frame.resources?.get("Font"));
  const dict = context.doc.resolveDictionary(fonts?.get(name));
  frame.text.font = {
    state: buildFontCodeReader(context.doc, dict, context.memo),
    vertical: isVerticalFont(context.doc, dict),
  };
  out.push({ operator: "setFont", operands: [resourceKeyOf(frame.scope, name), size] });
}

/** `Tj string`: the glyphs of the string, read with the current font. The last operand is the string, as in `'` and `"`. */
function emitShowText(
  context: PageContext,
  frame: StreamFrame,
  operands: readonly PdfValue[],
  out: PdfOperator[],
): void {
  const shown = operands[operands.length - 1];
  const glyphs: DecodedGlyph[] = [];
  if (shown?.kind === "string") appendStringGlyphs(shown.bytes, frame.text.font.state, glyphs, context.budget);
  out.push({ operator: "showText", operands: [frame.text.font.vertical ? verticalGlyphs(glyphs) : glyphs] });
}

/** `TJ [items]`: the glyphs of each string, in order, with the numbers (kerning) between them. */
function emitShowSpacedText(
  context: PageContext,
  frame: StreamFrame,
  operands: readonly PdfValue[],
  out: PdfOperator[],
): void {
  const array = operands[0];
  const items: unknown[] = [];
  if (array?.kind === "array") {
    for (const item of array.items) {
      if (item.kind === "number") {
        items.push(item.value);
        continue;
      }
      if (item.kind !== "string") continue;
      const glyphs: DecodedGlyph[] = [];
      appendStringGlyphs(item.bytes, frame.text.font.state, glyphs, context.budget);
      items.push(...(frame.text.font.vertical ? verticalGlyphs(glyphs) : glyphs));
    }
  }
  out.push({ operator: "showSpacedText", operands: [items] });
}

/** `BMC /tag` and `BDC /tag properties`. An optional-content group is named by its key in the page's /Properties
 *  (`buildLayerConfig` reads it); any other marked content is its tag. */
function emitMarkedContent(
  context: PageContext,
  frame: StreamFrame,
  op: string,
  operands: readonly PdfValue[],
  out: PdfOperator[],
): void {
  const tag = readName(operands[0]) ?? "";
  if (op === "BMC") {
    out.push({ operator: "beginMarkedContent", operands: [tag] });
    return;
  }
  const named = readName(operands[1]);
  const entry =
    named === undefined ? undefined : context.doc.resolveDictionary(frame.resources?.get("Properties"))?.get(named);
  if (tag === "OC" && entry !== undefined) {
    out.push({ operator: "beginMarkedContentProps", operands: ["OC", readGroupOperand(context.doc, entry)] });
    return;
  }
  // The marked-content id (`/MCID`, ISO 32000-1 §14.7.4.2) is what ties a glyph to the structure tree: it sits in an inline
  // property dictionary (`/P <</MCID 3>> BDC`) or in the page's /Properties under the operand's name.
  const properties = operands[1]?.kind === "dict" ? operands[1].entries : context.doc.resolveDictionary(entry);
  const mcid = context.doc.resolve(properties?.get("MCID"));
  out.push({ operator: "beginMarkedContentProps", operands: [tag, mcid?.kind === "number" ? mcid.value : null] });
}

/** A group operand, in the shape `buildLayerConfig` reads: an OCG by its key, a membership dictionary by its members. The
 *  key of a group is its reference (`<num>R`, then the generation when it is not 0, `formatReferenceKey`). */
function readGroupOperand(doc: PdfObjectsDocument, entry: PdfValue): unknown {
  const group = doc.resolveDictionary(entry);
  if (group === undefined) return null;
  const type = readName(doc.resolve(group.get("Type")));
  if (type === "OCG") return entry.kind === "ref" ? { type: "OCG", id: formatReferenceKey(entry) } : null;
  if (type === "OCMD") {
    const policy = readName(doc.resolve(group.get("P")));
    const members = doc.resolve(group.get("OCGs"));
    const ids =
      members?.kind === "array"
        ? members.items.flatMap((item) => (item.kind === "ref" ? [formatReferenceKey(item)] : []))
        : [];
    // Written limit, not a guard: `/VE`, the visibility expression of an OCMD (ISO 32000-1 §8.11.2.3), is not read.
    // An OCMD that declares `[/Not ocg1]` without `/P` is judged by the default rule (`AnyOn` over `/OCGs`), the
    // opposite verdict. Reading it needs a bounded recursive reader: the expression is nested and comes from the file.
    return { type: "OCMD", ids, policy: policy ?? null, expression: null };
  }
  return null;
}

/** The operator that marks a `Do` whose XObject could not be read: it paints nothing. */
export const UNREADABLE_XOBJECT_OPERATOR = "unreadableXObject";

/** The object an XObject entry names, its `/Subtype`, and whether it is a stencil mask (`/ImageMask true`, §8.9.6.2: it is
 *  painted with the fill colour, so it gets its own operation name). */
function readXObjectKind(
  doc: PdfObjectsDocument,
  declared: PdfValue | undefined,
): { readonly target: PdfValue | undefined; readonly subtype: string | undefined; readonly stencil: boolean } {
  const target = doc.resolve(declared);
  if (target?.kind !== "stream") return { target, subtype: undefined, stencil: false };
  const subtype = readName(doc.resolve(target.dictionary.get("Subtype")));
  const mask = subtype === "Image" ? doc.resolve(target.dictionary.get("ImageMask")) : undefined;
  return { target, subtype, stencil: mask?.kind === "bool" && mask.value };
}

/** `Do` of a form (inlined between its begin and end) or of an image (its name only: the picture is decoded downstream). */
function emitXObject(context: PageContext, frame: StreamFrame, name: string | undefined, out: PdfOperator[]): void {
  if (name === undefined) return;
  const xobjects = context.doc.resolveDictionary(frame.resources?.get("XObject"));
  const declared = xobjects?.get(name);
  // An XObject we cannot read fails alone. Its `/Subtype` is inside it: it may have been a
  // FORM carrying text (§8.10), so it is never called a lost picture. The page is published without it, and the marker
  // below counts it (`PdfExtractResult.unreadObjectsByPage`). What says its kind — `/Subtype`, and `/ImageMask` for an
  // image — is read with it: an indirect one that does not read leaves the XObject unread too (29/11/2026).
  const read = readResourcePart(() => readXObjectKind(context.doc, declared));
  if (read === undefined) {
    out.push({ operator: UNREADABLE_XOBJECT_OPERATOR, operands: [name] });
    return;
  }
  const { target, subtype, stencil } = read;
  if (target?.kind !== "stream") return;
  if (subtype === "Image") {
    // The resources the `Do` runs in travel with the name: an image of a form is found in the form's resources, not the page's.
    out.push({ operator: stencil ? "paintImageMaskXObject" : "paintImageXObject", operands: [name, frame.resources] });
    return;
  }
  if (subtype !== "Form" || frame.depth >= MAX_FORM_DEPTH) return;
  emitForm(context, frame, name, target, out);
}

/** The `/Matrix` of a form: its six numbers, or the identity when it is absent or not six numbers. */
function readFormMatrixValues(doc: PdfObjectsDocument, form: PdfStream): number[] {
  const matrixValues = doc.resolve(form.dictionary.get("Matrix"));
  const values =
    matrixValues?.kind === "array" && matrixValues.items.length === 6
      ? matrixValues.items.map((item) => readNumber(doc.resolve(item)))
      : undefined;
  return values !== undefined && values.every((value): value is number => value !== undefined)
    ? values
    : [1, 0, 0, 1, 0, 0];
}

/** The `/BBox` of a form (required, ISO 32000-1 §8.10.2, Table 95): its four numbers, or `undefined` when it is absent
 *  or not four numbers — then the walks clip nothing, as before it was read. */
function readFormBBoxValues(doc: PdfObjectsDocument, form: PdfStream): number[] | undefined {
  const box = doc.resolve(form.dictionary.get("BBox"));
  if (box?.kind !== "array" || box.items.length !== 4) return undefined;
  const values = box.items.map((item) => readNumber(doc.resolve(item)));
  return values.every((value): value is number => value !== undefined) ? values : undefined;
}

/** One form drawn by `Do`: begin, its own stream inlined, end. */
function emitForm(context: PageContext, frame: StreamFrame, name: string, form: PdfStream, out: PdfOperator[]): void {
  const childScope = childScopeOf(frame.scope, name);
  const resources = context.doc.resolveDictionary(form.dictionary.get("Resources")) ?? frame.resources;
  chargeFormCall(context.budget);
  out.push({
    operator: "paintFormXObjectBegin",
    operands: [readFormMatrixValues(context.doc, form), readFormBBoxValues(context.doc, form)],
  });
  // A form starts from the text state of the stream that draws it, and leaves the outer one as it was (§8.10.1).
  const child: StreamFrame = {
    program: formProgramOf(context.doc, form, OPS_PROGRAM, createOpsCompiler, priceOfStep),
    resources,
    scope: childScope,
    depth: frame.depth + 1,
    text: { font: frame.text.font, saved: [] },
    fill: { components: frame.fill.components, saved: [] },
  };
  emitContentStream(context, child, out);
  out.push({ operator: "paintFormXObjectEnd", operands: [] });
}

/* 🔴 TRIED AND SET ASIDE: THE CLIP RECTANGLE AS A CELL BOUNDARY. Some producers set a clip rectangle before the text of
 * each table box, which would be a signal for table reading order, a known weak spot. TWO REASONS IT IS NOT READ:
 *  · WE DO NOT READ CLIP PATHS AT ALL. `W` and `W*` are in no table of this file, so the signal does not exist for our
 *    code — and adding it is deeper PDF DECODING: a PDF defect is fixed on the PUBLISHED structure, not by decoding
 *    further.
 *  · IT IS EVERYWHERE: clip rectangles appear thousands of times across dozens of producers, tables or not. A signature
 *    that frequent cannot mean « cell » by itself; it would need a second, discriminating condition that is not measured.
 * What would reopen it: a measured discriminant (clip rectangles of one agreeing height, repeated, each immediately
 * followed by the text drawn inside it), AND a reason to read clip paths that the published structure cannot give. */

/** Components of a colour space whose operands we can convert WITHOUT colour management, by its name
 *  (ISO 32000-1 §8.6.4 device spaces, §8.6.5.2-3 CIE-based grey and RGB). Anything else — Lab, Indexed, Separation,
 *  DeviceN, Pattern — stays out: its operands are not colour components we could read. */
const DEVICE_SPACE_COMPONENTS: ReadonlyMap<string, number> = new Map([
  ["DeviceGray", 1],
  ["CalGray", 1],
  ["DeviceRGB", 3],
  ["CalRGB", 3],
  ["DeviceCMYK", 4],
]);

/** The components of a space written as an ARRAY: `[/ICCBased stream]`, `[/CalGray dict]`, `[/CalRGB dict]`. */
function countArraySpaceComponents(doc: PdfObjectsDocument, items: readonly PdfValue[]): number | undefined {
  const family = doc.resolve(items[0]);
  const cieBased = family?.kind === "name" ? DEVICE_SPACE_COMPONENTS.get(family.value) : undefined;
  if (cieBased !== undefined) return cieBased;
  if (family?.kind !== "name" || family.value !== "ICCBased") return undefined;
  const components = readNumber(doc.resolve(doc.resolveDictionary(items[1])?.get("N")));
  return components === 1 || components === 3 || components === 4 ? components : undefined;
}

/** How many components the space `name` has, when we can convert it; `undefined` otherwise.
 *
 * 🔴 WHY: without it a fill painted in a named space (`/Cs1 cs` then `0.65 sc`) kept the LAST colour understood —
 * black, most often — and the two greys of the bands behind a document's headings, the whole signal of its heading
 * levels, were flattened to one black.
 *
 * ⚠️ `/Alternate` IS NOT TRUSTED, on purpose. ISO 32000-1 §8.6.5.5 (Table 66) says `N` is 1, 3 or 4 and matches the
 * profile, and that a reader without colour management falls back on DeviceGray / DeviceRGB / DeviceCMYK according to
 * `N`, with no tint transform. A real file may declare `N = 1` with `/Alternate /DeviceRGB`, so the fallback is read
 * from `N` alone, and the operand COUNT must match it before anything is converted. */
function countSpaceComponents(
  doc: PdfObjectsDocument,
  frame: StreamFrame,
  name: string | undefined,
): number | undefined {
  const direct = name === undefined ? undefined : DEVICE_SPACE_COMPONENTS.get(name);
  if (direct !== undefined || name === undefined) return direct;
  const value = doc.resolve(doc.resolveDictionary(frame.resources?.get("ColorSpace"))?.get(name));
  if (value?.kind === "name") return DEVICE_SPACE_COMPONENTS.get(value.value);
  return value?.kind === "array" ? countArraySpaceComponents(doc, value.items) : undefined;
}

/** The `#rrggbb` of `sc`/`scn` operands read in a space of `components` components, or `undefined` when the count does
 *  not match — then the colour stays UNKNOWN rather than being guessed. */
function convertColourInSpace(components: number | undefined, values: readonly number[]): string | undefined {
  if (components === undefined || values.length !== components) return undefined;
  if (components === 1) return formatGreyHex(values[0]!);
  if (components === 3) return formatRgbHex(values[0]!, values[1]!, values[2]!);
  return formatCmykHex(values[0]!, values[1]!, values[2]!, values[3]!);
}

/** The fill colour a device colour operator sets (`g`, `rg`, `k`, §8.6.8), as a `#rrggbb` string. Any other
 *  operator, or a colour with the wrong number of components, sets nothing here: the caller keeps the colour it had.
 *  A colour in another space goes through `cs` and `sc`/`scn` (`emitFillSpaceOperator`). */
function readDeviceFillColour(
  op: string,
  numbers: readonly (number | undefined)[],
  allNumbers: boolean,
): string | undefined {
  if (!allNumbers) return undefined;
  const values = numbers as number[];
  if (op === "g" && values.length === 1) return formatGreyHex(values[0]!);
  if (op === "rg" && values.length === 3) return formatRgbHex(values[0]!, values[1]!, values[2]!);
  if (op === "k" && values.length === 4) return formatCmykHex(values[0]!, values[1]!, values[2]!, values[3]!);
  return undefined;
}

/** A plain JavaScript value of a content operand (what the walkers read): numbers, names as text, arrays as arrays. */
function toPlainValue(value: PdfValue): unknown {
  switch (value.kind) {
    case "number":
    case "name":
    case "bool":
      return value.value;
    case "array":
      return value.items.map(toPlainValue);
    case "null":
    case "string":
    case "dict":
    case "ref":
    case "stream":
      return undefined;
    default: {
      value satisfies never;
      return undefined;
    }
  }
}
