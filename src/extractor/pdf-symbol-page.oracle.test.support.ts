// 🔴 TEST ORACLE, FROZEN: `pdf-symbol-page.ts` as released in 1.0.1, whose font walk read every operator of a form at
// each call. `pdf-form-calls-equivalence.test.ts` compares the reader of today with it; it is never imported by the
// package and never edited, except to follow a renamed import.

/** The font objects of a page, read from OUR document (the font's dictionary), keyed by our font key: `scope + SCOPE_SEPARATOR
 *  + name`, the key our operators' `setFont` carries (`pdf-ops-ours.ts`). Each font is read in the resources of ITS scope:
 *  the page, or the form that declares it, at any nesting (ISO 32000-1 §8.10.1).
 *  Decides: nothing. NOT here: the verdict of a font (`./pdf-symbol-verdict.ts`), the fields of a font object
 *  (`./pdf-font-objects.ts`), the key's parts (`./pdf-font-bridge.ts`). */

import { collectFontNames, SCOPE_SEPARATOR, type FormResolver } from "./pdf-font-bridge.oracle.test.support";
import { readFontFacts, type FontFacts } from "./pdf-font-objects";
import type { PdfObjectsDocument, PdfPageEntry } from "./pdf-objects/document";
import type { PdfDictionary } from "./pdf-objects/objects";
import { readOptionalPart } from "./pdf-objects/refusal";
import type { ContentOperator } from "./pdf-objects/content";
import { pageContentOf, parsedFormOf } from "./pdf-page-content";

/** The font objects of a page, by our font key. A font that cannot be read is left out (ignorance: no verdict, no weight). */
export function readPageFontFacts(doc: PdfObjectsDocument, page: PdfPageEntry): ReadonlyMap<string, FontFacts> {
  // The resources that apply to each scope: the page's, and each form's (its own, or the calling scope's when it has none).
  const resourcesOf = new Map<string, PdfDictionary | undefined>([["", page.resources]]);
  // Walking the content visits every form that paints text, so that its resources are in `resourcesOf`.
  collectFontNames(pageContentOf(doc, page), createFormResolver(doc, resourcesOf));
  return collectFontObjects(doc, resourcesOf);
}

/** Resolves a form called from a scope, and records the resources of the form's own scope in `resourcesOf`. */
function createFormResolver(
  doc: PdfObjectsDocument,
  resourcesOf: Map<string, PdfDictionary | undefined>,
): FormResolver {
  return (name, scope) => {
    const parent = resourcesOf.get(scope);
    const xobjects = doc.resolveDictionary(parent?.get("XObject"));
    // An XObject we cannot read is not walked: the operator reader counts it as an unread XObject (`pdf-ops-ours.ts`,
    // `UNREADABLE_XOBJECT_OPERATOR`).
    const target = readOptionalPart(() => doc.resolve(xobjects?.get(name)));
    if (target?.kind !== "stream") return undefined;
    if ((doc.resolve(target.dictionary.get("Subtype")) as { value?: string } | undefined)?.value !== "Form")
      return undefined;
    let ops: readonly ContentOperator[];
    try {
      ops = parsedFormOf(doc, target);
    } catch {
      // A refusal of our reader on ONE form: it is not walked, and its fonts stay unknown.
      return undefined;
    }
    const childScope = scope === "" ? `form:${name}` : `${scope}/form:${name}`;
    resourcesOf.set(childScope, doc.resolveDictionary(target.dictionary.get("Resources")) ?? parent);
    return { ops, scope: childScope };
  };
}

/** The font objects declared in the resources of every scope, by our font key. */
function collectFontObjects(
  doc: PdfObjectsDocument,
  resourcesOf: ReadonlyMap<string, PdfDictionary | undefined>,
): ReadonlyMap<string, FontFacts> {
  const objects = new Map<string, FontFacts>();

  // One object per font DICTIONARY: several resource names naming the same font share it, which is how the runs tell
  // « the same font under another name » from a change of font (`pdf-source.ts`, `glyph-runs.ts#GlyphRunOptions.sameFont`).
  const byDict = new Map<PdfDictionary, FontFacts>();
  for (const [scope, resources] of resourcesOf) {
    const fonts = doc.resolveDictionary(resources?.get("Font"));
    for (const key of fonts?.keys?.() ?? []) {
      const font = doc.resolveDictionary(fonts?.get(key));
      if (font === undefined) continue;
      let object = byDict.get(font);
      if (object === undefined) {
        object = readFontFacts(doc, font);
        byDict.set(font, object);
      }
      objects.set(`${scope}${SCOPE_SEPARATOR}${key}`, object);
    }
  }
  return objects;
}
