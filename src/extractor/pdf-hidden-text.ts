/** "Nothing invisible": nothing a PDF viewer does not show is published, nor expected by the text control.
 *  Decides: whether the mode 3 glyphs of a page are dropped (`shouldDropModeHidden`), and how many glyphs of a page are
 *  read before the rest is cut (`MAX_FILTERED_GLYPHS`, `opsWithinGlyphBound`). The operators themselves are read by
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

/** The most glyphs of a page that are read: past it, the page keeps the text of its first `MAX_FILTERED_GLYPHS` glyphs in
 *  paint order, the rest is cut (`opsWithinGlyphBound`), and the page says so (`PdfSourcePage.hasCutText`, a
 *  `pdf-text-unread` notice of reason `limit`). The glyph objects cost hundreds of bytes each, so a hostile page of
 *  hundreds of thousands of glyphs would exhaust the memory of a hosted function. Starting value, to be calibrated: the
 *  largest real page we know holds about nine thousand characters. */
export const MAX_FILTERED_GLYPHS = 100_000;

/** The glyph items of one text-showing operator (its strings' glyphs; the numbers are spacing), or `undefined`. */
const shownItemsOf = (op: { operator: string; operands: unknown }): unknown[] | undefined => {
  if (op.operator !== "showText" && op.operator !== "showSpacedText") return undefined;
  const items = Array.isArray(op.operands) ? (op.operands[0] as unknown) : undefined;
  return Array.isArray(items) ? items : undefined;
};

/** The page's operators cut after their `bound`-th shown glyph (`MAX_FILTERED_GLYPHS`), counted WITHOUT building the glyphs
 *  (`readGlyphs` allocates one object each): the text-showing operator that crosses the bound keeps its glyphs up to it,
 *  and every operator after it is left out of the glyph reading. `cut` says whether anything was. The walk stops at the
 *  bound, so a hostile page pays nothing for the glyphs past it. */
export function opsWithinGlyphBound<Op extends { operator: string; operands: unknown }>(
  ops: readonly Op[],
  bound: number,
): { ops: readonly Op[]; cut: boolean } {
  let glyphCount = 0;
  for (let index = 0; index < ops.length; index++) {
    const op = ops[index]!;
    const items = shownItemsOf(op);
    if (items === undefined) continue;
    for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
      if (typeof items[itemIndex] === "number") continue;
      if (glyphCount >= bound) {
        const operands = op.operands as unknown[];
        const kept = { ...op, operands: [items.slice(0, itemIndex), ...operands.slice(1)] };
        return { ops: [...ops.slice(0, index), kept], cut: true };
      }
      glyphCount += 1;
    }
  }
  return { ops, cut: false };
}

/** Are the mode 3 glyphs of this page dropped? Only when the page also paints visible text (`glyphs` is `readGlyphs`'s
 *  output, `hiddenReason` set): a page whose every glyph is invisible is an OCR layer over a scan. The ONE rule, for the
 *  pages whose runs are built from glyphs (`glyph-runs.ts`). */
export const shouldDropModeHidden = (glyphs: readonly GlyphFragment[]): boolean =>
  glyphs.some(
    (glyph) =>
      glyph.hiddenReason === undefined && glyph.isUnpainted === undefined && !glyph.isSpace && glyph.text.trim() !== "",
  );
