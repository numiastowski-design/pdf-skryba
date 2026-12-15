/** "Nothing invisible": nothing a PDF viewer does not show is published, nor expected by the text control.
 *  Decides: whether the mode 3 glyphs of a page are dropped (`shouldDropModeHidden`), and how many glyphs of a page are
 *  read before the rest is cut (`MAX_FILTERED_GLYPHS`, applied by `pdf-glyph-source.ts#appendStringGlyphs`). The operators themselves are read by
 *  `glyph-positions.ts#readGlyphs`. NOT here: the crop box (text outside it is cut where the page reads glyphs: a
 *  straddling word keeps its visible letters only), and the per-glyph verdict (`glyph-positions.ts#isGlyphDropped`).
 *  A hidden glyph makes no run, so the published page and the control both read runs built without it, and there is
 *  ONE source of truth for "invisible".
 *
 *  Hidden means (ISO 32000-1): text rendering mode 3 (§9.3.6, Table 106; mode 7, clip only, is published), or optional
 *  content whose group is OFF in the default configuration (§8.11.4, /OCProperties /D). Mode 3 text is dropped only on
 *  a page that also has visible text: a page whose every glyph is mode 3 is an OCR layer over a scan, which stays
 *  published (accepted limit: a scan that also carries a small visible stamp loses its OCR layer).
 *  Text painted UNDER a solid opaque rectangle filled later is not published since 15/12/2026 (03-toolkit p1 « Letter to
 *  Deputy Ministers » under the cover's navy background: `glyph-covers.ts`, which says what opacity it reads and when it
 *  abstains). Accepted limit: text under a later PICTURE is published (some OCR layers lie under their scan), and so is
 *  text under any other shape or under a graphics state dictionary. Text cut by its box's clip is not published since
 *  15/12/2026 (05-libya p3 « Theory »: `glyph-positions.ts#inkMatrix`). */

import type { GlyphFragment } from "./glyph-positions";

/** The most glyphs of a page that are read: past it, the page keeps the text of its first `MAX_FILTERED_GLYPHS` glyphs in
 *  paint order, the rest is never decoded (`pdf-glyph-source.ts#appendStringGlyphs`, which closes the page's operators
 *  with `pdf-ops-ours.ts#GLYPHS_CUT_OPERATOR`), and the page says so (`PdfSourcePage.hasCutText`, a
 *  `pdf-text-unread` notice of reason `limit`). The glyph objects cost hundreds of bytes each. Starting value, to be
 *  calibrated, between two populations: the real pages — the largest we know holds about nine thousand characters, eleven
 *  times below the bound — and the hostile page, a content-stream bomb of about 70 KB that paints tens of millions of
 *  codes (`(AAAA…) Tj`), which would exhaust the memory of a hosted function. */
export const MAX_FILTERED_GLYPHS = 100_000;

/** The most glyphs of a DOCUMENT that are read, all pages together (global review of 11/12/2026): past it, every later
 *  page is cut as a page past `MAX_FILTERED_GLYPHS` is, and says so. A form drawn by many pages is decoded once but
 *  paints on each, so a 13 KB file of 40 pages painting one 50 000-glyph form cost 92 s, linear in the pages. Starting
 *  value, to be calibrated, between two populations: the real documents — the largest of the 120 of the reference set
 *  paints 265 080 glyphs on 113 pages, close to four times below — and that hostile file, two million glyphs at 40 pages.
 *  Counted where the glyphs are made (`pdf-glyph-source.ts#appendStringGlyphs`), in the document's memo. */
export const MAX_DOCUMENT_GLYPHS = 1_000_000;

/** Are the mode 3 glyphs of this page dropped? Only when the page also paints visible text (`glyphs` is `readGlyphs`'s
 *  output, `hiddenReason` set): a page whose every glyph is invisible is an OCR layer over a scan. The ONE rule, for the
 *  pages whose runs are built from glyphs (`glyph-runs.ts`). */
export const shouldDropModeHidden = (glyphs: readonly GlyphFragment[]): boolean =>
  glyphs.some(
    (glyph) =>
      glyph.hiddenReason === undefined && glyph.isUnpainted === undefined && !glyph.isSpace && glyph.text.trim() !== "",
  );
