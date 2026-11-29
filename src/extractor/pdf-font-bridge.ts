/** THE FONT-NAME BRIDGE: the "scope + name" key of each `Tf` of a stream, shared by OUR font objects
 *  (`./pdf-symbol-page.ts`) and our operators (`./pdf-ops-ours.ts`), so that the font a `setFont` names is found among
 *  the font objects of its page.
 *  Decides: that the key is read by walking the stream's `Tf` in order, forms unrolled — the caller says what a form name
 *  resolves to (`FormResolver`), and `ResolvedForm` is a UNION of its BYTES, tokenized here, of its OPERATORS when the
 *  caller already holds them, or of its PROGRAM (`fontProgramOf`): a form drawn ten times is read once per document,
 *  and each call walks only its `Tf` and `Do` (`pdf-form-program.ts`).
 *  WHY THE KEY CARRIES A SCOPE: a resource name is unique only within ITS scope, and a form XObject brings its own
 *  resources (ISO 32000-1 §8.10.1, §7.8.3). A key without a scope would answer the fields of one font for another — a
 *  weight or a Type 3 scale taken from a neighbour — without any test seeing it.
 *  NOT here: the fields themselves (`./pdf-font-objects.ts`), the glyphs (`./pdf-glyph-source.ts`), the boundary
 *  that chooses (`./pdf-source.ts`). */

import { chargeFormCall } from "./pdf-glyph-source";
import { HEAP_BYTES_PER_NODE } from "./pdf-objects/bounds";
import { readContentOperators, type ContentOperator } from "./pdf-objects/content";
import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfStream, PdfValue } from "./pdf-objects/objects";
import {
  compileProgram,
  formProgramOf,
  walkProgram,
  type CompiledOperator,
  type FormProgram,
  type SilentScope,
} from "./pdf-form-program";

/** The value of a name operand; `undefined` for anything else. */
const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

/** §8.10: as many levels of nested forms as our glyph reader follows (`pdf-glyph-source.ts`). */
const MAX_FORM_DEPTH = 8;

/** The separator of a "scope + name" key: a character a resource name cannot carry (a NUL byte). */
export const SCOPE_SEPARATOR = "\u0000";

/** The scope of the form `name` drawn from the scope `scope`: `form:<name>`, then `<scope>/form:<name>`. The name is
 *  ESCAPED (`\` and `/` each get a `\` before them): a name may carry a `/` (`/a#2Fform:b`, §7.3.5), and the page form
 *  `a/form:b` would otherwise share the scope of the form `b` drawn by the page form `a` — the `/F1` of one answering
 *  for the `/F1` of the other (review of formes-1.0.2). */
export function childScopeOf(scope: string, name: string): string {
  const escaped = name.replaceAll("\\", "\\\\").replaceAll("/", "\\/");
  return scope === "" ? `form:${escaped}` : `${scope}/form:${escaped}`;
}

/** What this walk keeps of an operator: the name a `Tf` sets (`undefined` when it names none). */
export type FontStep = string | undefined;

/** A resolved form: its stream, and its SCOPE — the form's unique path from the page. */
export type ResolvedForm = { readonly scope: string } & (
  | { readonly data: Uint8Array } // the form's bytes, to tokenize here
  | { readonly ops: readonly ContentOperator[] } // its operators, when the resolver already has them tokenized
  | { readonly program: FormProgram<FontStep> } // its program, compiled once per document (`fontProgramOf`)
);

/** What a resolver answers for a `Do` it tried to read and could not: nothing is walked, and the `Do` is visited again
 *  at its next call, never taken for silent. Visiting it again is cheap: an object whose read failed is read once per
 *  document, its refusal remembered and charged once (`pdf-objects/document.ts#objectOf`). */
export const UNREAD_FORM = Symbol("form not read");

/** Resolves the name of a form called from the scope `scope` (the page has the scope `""`).
 *  `silentScopeOf`, when the resolver gives it, is the memory of the silent `Do` of the stream of `scope`
 *  (`pdf-form-program.ts#SilentScope`, `undefined` when that stream has no XObject); the resolver then answers `undefined`
 *  ONLY for a `Do` that does nothing every time. Without it, every `Do` is resolved at every call. */
export interface FormResolver {
  (name: string, scope: string): ResolvedForm | typeof UNREAD_FORM | undefined;
  readonly silentScopeOf?: (scope: string) => SilentScope | undefined;
}

/** The kind of a form's program for this walk, in the document's cache. */
const FONT_PROGRAM = Symbol("form program of the font walk");

/** What an operator becomes for this walk: a `Tf` keeps its name, a `Do` the name it draws (`""` when its operand is not
 *  a name, as it always was); every other operator does nothing here, and is dropped once. */
function compileFontOperator({ operator, operands }: ContentOperator): CompiledOperator<FontStep> {
  if (operator === "Tf") return { step: readName(operands[0]) };
  return operator === "Do" ? { call: readName(operands[0]) ?? "" } : undefined;
}

/** The program of a form for this walk, compiled once per document: what a resolver hands back as `{ program }`. */
export function fontProgramOf(doc: PdfObjectsDocument, form: PdfStream): FormProgram<FontStep> {
  return formProgramOf(
    doc,
    form,
    FONT_PROGRAM,
    () => compileFontOperator,
    () => HEAP_BYTES_PER_NODE,
  );
}

/** The `Tf` of a stream, tied to their scope. Forms unroll at EVERY level (§8.10.1): a form nested in a form is
 *  called by the form, with the latter's resources. */
export function collectFontNames(content: Uint8Array, resolve: FormResolver): (string | undefined)[] {
  const walk: FontKeyWalk = { resolve, budget: { forms: 0 }, into: [] };
  collectFontKeys(compileProgram(readContentOperators(content), compileFontOperator), walk, "", 0);
  return walk.into;
}

/** The program of a resolved form. */
function programOf(form: ResolvedForm): FormProgram<FontStep> {
  if ("program" in form) return form.program;
  return compileProgram("ops" in form ? form.ops : readContentOperators(form.data), compileFontOperator);
}

/** A scope in which no `Do` is skipped: every name is taken as present, and none is ever found silent (a resolver
 *  without `silentScopeOf` does not say which `Do` do nothing). */
function everyCallOf(program: FormProgram<FontStep>): SilentScope {
  const present = new Map<string, PdfValue>([...program.calls.keys()].map((name) => [name, { kind: "null" }]));
  return { xobjects: present, silent: new Set(), candidates: new WeakMap() };
}

/** What one page's walk shares: how to resolve a form, the form budget of the page, and the keys found so far. */
interface FontKeyWalk {
  readonly resolve: FormResolver;
  readonly budget: { forms: number };
  readonly into: (string | undefined)[];
}

/** The `Tf` of a stream, tied to their SCOPE: the page (`""`) or the form that holds them (`form:<name>`, then
 *  `form:<name>/form:<name>` for a nested form).
 *  🔴 A form has its own resources (§8.10.1): its `Tf /F1` is not the page's font `/F1`. Without this tie, the fonts
 *  declared inside forms — the case of many exported designs — were not found, and their weight became "unknown". */
function collectFontKeys(program: FormProgram<FontStep>, walk: FontKeyWalk, scope: string, depth: number): void {
  const { resolve } = walk;
  walkProgram(program, {
    before: () => undefined,
    step: (name) => {
      walk.into.push(name === undefined ? undefined : `${scope}${SCOPE_SEPARATOR}${name}`);
    },
    // Past the depth ceiling no `Do` is resolved: none is visited, and none is taken for silent.
    scope: () => {
      if (depth >= MAX_FORM_DEPTH) return undefined;
      return resolve.silentScopeOf === undefined ? everyCallOf(program) : resolve.silentScopeOf(scope);
    },
    call: (name) => {
      const form = resolve(name, scope);
      if (form === undefined) return resolve.silentScopeOf === undefined;
      if (form === UNREAD_FORM) return true;
      // Counted across the whole page, like the two other readers that unroll forms.
      chargeFormCall(walk.budget);
      collectFontKeys(programOf(form), walk, form.scope, depth + 1);
      return true;
    },
  });
}
