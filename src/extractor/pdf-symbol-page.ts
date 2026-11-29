/** The font objects of a page, read from OUR document (the font's dictionary), keyed by our font key: `scope + SCOPE_SEPARATOR
 *  + name`, the key our operators' `setFont` carries (`pdf-ops-ours.ts`). Each font is read in the resources of ITS scope:
 *  the page, or the form that declares it, at any nesting (ISO 32000-1 §8.10.1).
 *  Decides: nothing. NOT here: the verdict of a font (`./pdf-symbol-verdict.ts`), the fields of a font object
 *  (`./pdf-font-objects.ts`), the key's parts (`./pdf-font-bridge.ts`). */

import {
  collectFontNames,
  fontProgramOf,
  SCOPE_SEPARATOR,
  UNREAD_FORM,
  type FontStep,
  type FormResolver,
  type ResolvedForm,
} from "./pdf-font-bridge";
import { readFontFacts, type FontFacts } from "./pdf-font-objects";
import { createSilentCalls, type FormProgram } from "./pdf-form-program";
import type { PdfObjectsDocument, PdfPageEntry } from "./pdf-objects/document";
import type { PdfDictionary } from "./pdf-objects/objects";
import { readResourcePart } from "./pdf-objects/refusal";
import { pageContentOf } from "./pdf-page-content";

/** The font objects of a page, by our font key. A font that cannot be read is left out (ignorance: no verdict, no weight). */
export function readPageFontFacts(doc: PdfObjectsDocument, page: PdfPageEntry): ReadonlyMap<string, FontFacts> {
  // The resources that apply to each scope: the page's, and each form's (its own, or the calling scope's when it has none).
  const resourcesOf = new Map<string, PdfDictionary | undefined>([["", page.resources]]);
  // Walking the content visits every form that paints text, so that its resources are in `resourcesOf`.
  collectFontNames(pageContentOf(doc, page), createFormResolver(doc, resourcesOf));
  return collectFontObjects(doc, resourcesOf);
}

/** Resolves a form called from a scope, and records the resources of the form's own scope in `resourcesOf`. It answers
 *  `undefined` only for a `Do` that does nothing every time (not a stream, not a form), so the walk may skip it for the
 *  page (`silentScopeOf`); a read that failed is `UNREAD_FORM`, visited again at each call, cheaply: the failed read
 *  is remembered and charged once (`pdf-objects/document.ts#objectOf`). */
function createFormResolver(
  doc: PdfObjectsDocument,
  resourcesOf: Map<string, PdfDictionary | undefined>,
): FormResolver {
  const xobjectsOf = (scope: string): PdfDictionary | undefined =>
    doc.resolveDictionary(resourcesOf.get(scope)?.get("XObject"));
  const silent = createSilentCalls();
  const resolve = (name: string, scope: string): ResolvedForm | typeof UNREAD_FORM | undefined => {
    const parent = resourcesOf.get(scope);
    const xobjects = xobjectsOf(scope);
    // An XObject we cannot read is not walked: the operator reader counts it as an unread XObject (`pdf-ops-ours.ts`,
    // `UNREADABLE_XOBJECT_OPERATOR`).
    // Its `/Subtype` with it: an indirect `/Subtype` that does not read leaves the XObject unread too (29/11/2026).
    const read = readResourcePart(() => {
      const target = doc.resolve(xobjects?.get(name));
      const subtype = target?.kind === "stream" ? doc.resolve(target.dictionary.get("Subtype")) : undefined;
      return { target, isForm: (subtype as { value?: string } | undefined)?.value === "Form" };
    });
    if (read === undefined) return UNREAD_FORM;
    const { target } = read;
    if (target?.kind !== "stream" || !read.isForm) return undefined;
    let program: FormProgram<FontStep>;
    try {
      program = fontProgramOf(doc, target);
    } catch {
      // A refusal of our reader on ONE form: it is not walked, and its fonts stay unknown.
      return UNREAD_FORM;
    }
    const childScope = scope === "" ? `form:${name}` : `${scope}/form:${name}`;
    resourcesOf.set(childScope, doc.resolveDictionary(target.dictionary.get("Resources")) ?? parent);
    return { program, scope: childScope };
  };
  return Object.assign(resolve, {
    silentScopeOf: (scope: string) => {
      const xobjects = xobjectsOf(scope);
      return xobjects === undefined ? undefined : silent.scopeOf(xobjects);
    },
  });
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
