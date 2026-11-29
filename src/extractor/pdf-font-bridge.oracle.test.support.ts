// 🔴 TEST ORACLE, FROZEN: `pdf-font-bridge.ts` as released in 1.0.1, which read every operator of a form at each call.
// `pdf-form-calls-equivalence.test.ts` compares the reader of today with it; it is never imported by the package and
// never edited, except to follow a renamed import.

/** THE FONT-NAME BRIDGE: the "scope + name" key of each `Tf` of a stream, shared by OUR font objects
 *  (`./pdf-symbol-page.ts`) and our operators (`./pdf-ops-ours.ts`), so that the font a `setFont` names is found among
 *  the font objects of its page.
 *  Decides: that the key is read by walking the stream's `Tf` in order, forms unrolled — the caller says what a form name
 *  resolves to (`FormResolver`), and `ResolvedForm` is a UNION of its BYTES, tokenized here, or of its OPERATORS when the
 *  caller already holds them: a form drawn ten times is tokenized once per document.
 *  WHY THE KEY CARRIES A SCOPE: a resource name is unique only within ITS scope, and a form XObject brings its own
 *  resources (ISO 32000-1 §8.10.1, §7.8.3). A key without a scope would answer the fields of one font for another — a
 *  weight or a Type 3 scale taken from a neighbour — without any test seeing it.
 *  NOT here: the fields themselves (`./pdf-font-objects.ts`), the glyphs (`./pdf-glyph-source.ts`), the boundary
 *  that chooses (`./pdf-source.ts`). */

import { chargeFormCall } from "./pdf-glyph-source";
import { readContentOperators, type ContentOperator } from "./pdf-objects/content";
import type { PdfValue } from "./pdf-objects/objects";

/** The value of a name operand; `undefined` for anything else. */
const readName = (value: PdfValue | undefined): string | undefined =>
  value?.kind === "name" ? value.value : undefined;

/** §8.10: as many levels of nested forms as our glyph reader follows (`pdf-glyph-source.ts`). */
const MAX_FORM_DEPTH = 8;

/** The separator of a "scope + name" key: a character a resource name cannot carry (a NUL byte). */
export const SCOPE_SEPARATOR = "\u0000";

/** A resolved form: its stream, and its SCOPE — the form's unique path from the page. */
export type ResolvedForm = { readonly scope: string } & (
  | { readonly data: Uint8Array } // the form's bytes, to tokenize here
  | { readonly ops: readonly ContentOperator[] } // its operators, when the resolver already has them tokenized (once per document)
);

/** Resolves the name of a form called from the scope `scope` (the page has the scope `""`). */
export type FormResolver = (name: string, scope: string) => ResolvedForm | undefined;

/** The `Tf` of a stream, tied to their scope. Forms unroll at EVERY level (§8.10.1): a form nested in a form is
 *  called by the form, with the latter's resources. */
export function collectFontNames(content: Uint8Array, resolve: FormResolver): (string | undefined)[] {
  const walk: FontKeyWalk = { resolve, budget: { forms: 0 }, into: [] };
  collectFontKeys(content, walk, "", 0);
  return walk.into;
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
function collectFontKeys(
  content: Uint8Array | readonly ContentOperator[],
  walk: FontKeyWalk,
  scope: string,
  depth: number,
): void {
  for (const { operator, operands } of content instanceof Uint8Array ? readContentOperators(content) : content) {
    if (operator === "Tf") {
      const name = readName(operands[0]);
      walk.into.push(name === undefined ? undefined : `${scope}${SCOPE_SEPARATOR}${name}`);
    } else if (operator === "Do" && depth < MAX_FORM_DEPTH) {
      const form = walk.resolve(readName(operands[0]) ?? "", scope);
      if (form === undefined) continue;
      // Counted across the whole page, like the two other readers that unroll forms (a loop, not `push(...)`: a spread of
      // a very long list is a stack overflow, not a refusal).
      chargeFormCall(walk.budget);
      collectFontKeys("ops" in form ? form.ops : form.data, walk, form.scope, depth + 1);
    }
  }
}
