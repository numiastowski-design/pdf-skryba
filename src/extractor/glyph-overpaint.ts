/** The overpaint merge of the glyph walk (`glyph-positions.ts#filterGlyphs`): one mark painted twice is one glyph. Pure. */

import type { GlyphFragment } from "./glyph-positions";

/**
 * A GLYPH IS IDENTIFIED BY ITS CHARACTER AND ITS POSITION.
 *
 * Two marks at the same point are not two characters: they are **one mark
 * painted twice**. This function therefore removes nothing — it applies the
 * definition. The conservation property of `layout/cell-text` holds
 * entirely under this definition, and **there is no exception here to
 * delimit**.
 *
 * **The wording is deliberate.** Written as a "narrow exception", someone
 * would find it one day and widen it — *since the principle is
 * already breached*. Written as the definition of what a glyph IS, it
 * opens nothing.
 *
 * **No restriction of context, and that is intended.** The merge does not
 * only apply to merged cells: two strictly co-located glyphs
 * are a paint duplicate everywhere. Restricting would protect against nothing
 * and add a condition that would have to be explained.
 *
 * **It is the STRICT condition that protects**: same character, same position.
 * Two different characters at the same point, or the same character at distinct
 * points, are never merged — they come out as they are.
 *
 * The position tolerance is 0.01 pt, a hundredth of the PDF point: far
 * below any real typographic gap, and just enough to absorb the
 * noise of a matrix composition. The first occurrence is kept,
 * hence the reading order of the document too.
 */
export function collapseOverpaint(glyphs: readonly GlyphFragment[]): GlyphFragment[] {
  const seen = new Map<string, GlyphFragment>();
  const collapsed: GlyphFragment[] = [];
  for (const glyph of glyphs) {
    const key = `${Math.round(glyph.x * 100)}|${Math.round(glyph.y * 100)}|${glyph.text}`;
    const first = seen.get(key);
    if (first === undefined) {
      const kept = { ...glyph };
      seen.set(key, kept);
      collapsed.push(kept);
      continue;
    }
    first.paintCount += 1;
  }
  return collapsed;
}
