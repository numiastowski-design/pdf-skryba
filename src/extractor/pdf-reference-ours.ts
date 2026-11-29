/** The SECOND READING of a page's text (`PdfReferenceTextRun`), built from our own glyph geometry: one run per
 *  text-showing operator, its letters in paint order, its vertical centre.
 *  Decides: what a run holds (the letters of ONE operator, hidden ones left out, in the order the glyphs were painted),
 *  its vertical centre (the mean of `y + height / 2` over its glyphs), its marked-content identifier (`<page>_mc<n>`, the
 *  form the structure tree names its marked content with, ISO 32000-1 §14.7.4), its artifact flag (§14.8.2.2), and its
 *  rotation (a text rendering matrix that is not upright).
 *  🔴 The same geometry as the runs: the control compares the LETTERS and their ORDER of two groupings, not two
 *  geometries.
 *  NOT here: the note marks (`pdf-source.ts`, from the structure tree), the choice of which page is read this way. */

import type { GlyphFragment } from "./glyph-positions";
import type { PdfReferenceTextRun } from "./pdf-source";

/** How far from zero the `b` and `c` of a glyph's matrix may be for the glyph to count as upright (no rotation, no
 *  shear). Anything beyond is a rotated run. */
const UPRIGHT_EPSILON = 1e-9;

/** The reference text runs of a page, from its glyphs in paint order. `pageObjectId` is the page's object identifier
 *  (`p<num>R<gen>`), the prefix of its marked-content identifiers. */
export function buildReferenceTextRuns(
  glyphs: readonly GlyphFragment[],
  pageObjectId: string | undefined,
): PdfReferenceTextRun[] {
  const runs: PdfReferenceTextRun[] = [];
  let group: GlyphFragment[] = [];
  const closeGroup = (): void => {
    if (group.length === 0) return;
    runs.push(buildReferenceRun(group, pageObjectId), ...copyOverpaintedRuns(group, pageObjectId));
    group = [];
  };
  for (const glyph of glyphs) {
    if (glyph.hiddenReason !== undefined) continue;
    if (group.length > 0 && group[0]!.runId !== glyph.runId) closeGroup();
    group.push(glyph);
  }
  closeGroup();
  return runs;
}

/** A mark painted k times at one point is ONE glyph carrying `paintCount` k (`glyph-positions.ts#collapseOverpaint`),
 *  but the text layer reads k runs: a header painted three times over a cell that spans three columns. The k - 1
 *  others are what the table stage records as deliberate removals, so the reference must still hold them, or the
 *  control counts the removal against letters that were never there. One extra run per further painting of each
 *  stretch of equally over-painted glyphs. */
function copyOverpaintedRuns(group: readonly GlyphFragment[], pageObjectId: string | undefined): PdfReferenceTextRun[] {
  const copies: PdfReferenceTextRun[] = [];
  let start = 0;
  while (start < group.length) {
    const paintCount = group[start]!.paintCount;
    let end = start + 1;
    while (end < group.length && group[end]!.paintCount === paintCount) end += 1;
    if (paintCount > 1) {
      const stretch = buildReferenceRun(group.slice(start, end), pageObjectId);
      for (let copy = 1; copy < paintCount; copy += 1) copies.push(stretch);
    }
    start = end;
  }
  return copies;
}

/** The reference run of one group of glyphs, all painted by one operator. */
function buildReferenceRun(group: readonly GlyphFragment[], pageObjectId: string | undefined): PdfReferenceTextRun {
  const first = group[0]!;
  const verticalCentre = group.reduce((sum, glyph) => sum + glyph.y + glyph.height / 2, 0) / group.length;
  const isRotated = group.some(
    (glyph) => Math.abs(glyph.matrix.b) > UPRIGHT_EPSILON || Math.abs(glyph.matrix.c) > UPRIGHT_EPSILON,
  );
  const mcid = first.mcid;
  return {
    text: group.map((glyph) => glyph.text).join(""),
    verticalCentre,
    ...(first.isArtifact === true ? { isArtifact: true as const } : {}),
    ...(mcid !== undefined && pageObjectId !== undefined ? { markedContentId: `${pageObjectId}_mc${mcid}` } : {}),
    ...(isRotated ? { isRotated: true as const } : {}),
  };
}
