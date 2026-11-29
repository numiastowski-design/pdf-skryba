/** "Nothing invisible": nothing a PDF viewer does not show is published, nor expected by the text control.
 *  Decides: whether the mode 3 glyphs of a page are dropped (`shouldDropModeHidden`), and how many glyphs a page may show
 *  before its glyphs are refused (`MAX_FILTERED_GLYPHS`, `countShownGlyphs`). The operators themselves are read by
 *  `glyph-positions.ts#readGlyphs`. NOT here: the crop box (text outside it is cut where the page reads glyphs: a
 *  straddling word keeps its visible letters only), and the per-glyph verdict (`glyph-positions.ts#isGlyphDropped`).
 *  A hidden glyph makes no run, so the published page and the control both read runs built without it, and there is
 *  ONE source of truth for "invisible".
 *
 *  Hidden means (ISO 32000-1): text rendering mode 3 (§9.3.6, Table 106; mode 7, clip only, is published), or optional
 *  content whose group is OFF in the default configuration (§8.11.4, /OCProperties /D). Mode 3 text is dropped only on
 *  a page that also has visible text: a page whose every glyph is mode 3 is an OCR layer over a scan, which stays
 *  published (accepted limit: a scan that also carries a small visible stamp loses its OCR layer). */

import type { GlyphFragment } from "./glyph-positions";

/** The most glyphs a page may show: past it the page's glyphs are not built (`pdf-source.ts` refuses them as
 *  `FILE_UNSAFE`, and the page keeps no text, its reason `limit`). The glyph objects cost hundreds of bytes each, so a
 *  hostile page of hundreds of thousands of glyphs would exhaust the memory of a hosted function. Starting value, to be
 *  calibrated: the largest real page we know holds about nine thousand characters. */
export const MAX_FILTERED_GLYPHS = 100_000;

/** The glyphs the page's text-showing operators paint, counted WITHOUT building them (`readGlyphs` allocates one
 *  object each): lets the caller refuse a hostile page before paying its heap. */
export function countShownGlyphs(ops: readonly { operator: string; operands: unknown }[]): number {
  let glyphCount = 0;
  for (const { operator, operands } of ops) {
    if (operator !== "showText" && operator !== "showSpacedText") continue;
    const items = Array.isArray(operands) ? (operands[0] as unknown) : undefined;
    if (!Array.isArray(items)) continue;
    for (const item of items) if (typeof item !== "number") glyphCount += 1;
    if (glyphCount > MAX_FILTERED_GLYPHS) return glyphCount;
  }
  return glyphCount;
}

/** Are the mode 3 glyphs of this page dropped? Only when the page also paints visible text (`glyphs` is `readGlyphs`'s
 *  output, `hiddenReason` set): a page whose every glyph is invisible is an OCR layer over a scan. The ONE rule, for the
 *  pages whose runs are built from glyphs (`glyph-runs.ts`). */
export const shouldDropModeHidden = (glyphs: readonly GlyphFragment[]): boolean =>
  glyphs.some(
    (glyph) =>
      glyph.hiddenReason === undefined && glyph.isUnpainted === undefined && !glyph.isSpace && glyph.text.trim() !== "",
  );
