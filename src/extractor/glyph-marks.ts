/** THE MARKS OF A GLYPH a viewer does not show (`./glyph-positions.ts#GlyphFragment.hiddenReason`), and which one its
 *  layer, its rendering mode and its white colour give it; the modes that paint nothing, and those that hide. Moved out of `./glyph-positions.ts` on 18/12/2026 with the
 *  mark `"ground"`.
 *  NOT here: the verdicts themselves (`./glyph-positions.ts`, `./glyph-grounds.ts`, `./glyph-covers.ts`), nor what each
 *  mark does to the published text (`./glyph-positions.ts#filterGlyphs`). */
import type { GlyphFragment } from "./glyph-positions";

/** Text rendering modes that paint NOTHING themselves: 3 (neither fill nor stroke) and 7 (add to the clip only) - ISO
 *  32000-1 §9.3.6, Table 106. ONE set for "does this page have visible text": the scan/OCR-layer verdict
 *  (`images/pdf-page-images.ts#isOcrLayerPage`, on the counts of `tables/detect/page-walk.ts`) and the filter of `pdf-hidden-text.ts` both count only glyphs outside it, so they cannot
 *  disagree on a page (a scan with an OCR layer and some mode 7 text is an OCR page for both). */
export const NOT_PAINTED_MODES: ReadonlySet<number> = new Set([3, 7]);

/** The modes whose text is HIDDEN by the rule "Nothing invisible" (what is dropped): only 3. Mode 7 is published
 *  (a gradient title exported from a slide program is visible through its clip). Bias, chosen: an
 *  unpainted stencil is published. */
export const INVISIBLE_TEXT_MODES: ReadonlySet<number> = new Set([3]);

export type HiddenMark = Pick<GlyphFragment, "hiddenReason" | "isUnpainted">;

export const NO_MARK: HiddenMark = {};
export const SIZE_MARK: HiddenMark = { hiddenReason: "size" };
export const CLIP_MARK: HiddenMark = { hiddenReason: "clip" };
export const GROUND_MARK: HiddenMark = { hiddenReason: "ground" };
const LAYER_MARK: HiddenMark = { hiddenReason: "layer" };
const MODE_MARK: HiddenMark = { hiddenReason: "mode" };
const PAINT_MARK: HiddenMark = { hiddenReason: "paint" };
const UNPAINTED_MARK: HiddenMark = { isUnpainted: true };

/** The mark of a glyph by its layer, its rendering mode, then white on the bare page. */
export function readHiddenMark(layerHidden: boolean, textRenderMode: number, whiteOnPage: boolean): HiddenMark {
  if (layerHidden) return LAYER_MARK;
  if (INVISIBLE_TEXT_MODES.has(textRenderMode)) return MODE_MARK;
  if (NOT_PAINTED_MODES.has(textRenderMode)) return UNPAINTED_MARK;
  return whiteOnPage ? PAINT_MARK : NO_MARK;
}
