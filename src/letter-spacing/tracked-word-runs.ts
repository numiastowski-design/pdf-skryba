/** The text of a run of the page flow that holds a TRACKED WORD (« p e ut » → « peut »), taken back from the glyphs when
 *  two readings agree: the glyphs read with the run builder's word gap must give the run's own text, and only the gaps
 *  inside a tracked word (`layout/tracked-words.ts`) then lose their space.
 *  NOT here: the letter-spaced run of single letters (`./pdf-letter-spacing.ts`, its caller, which tries it first), a
 *  table cell's line (`tables/render/cell-words.ts`, the same selection with that family's copy of the values), nor the
 *  run builder (`extractor/glyph-runs.ts`), which writes the space and is left untouched.
 *
 * THE CASE (sd-3764044 p2, 12/12/2026). PowerPoint writes « peut » and « être » as runs of their own, letters 0.066 to
 * 0.103 em apart, in a line whose other words are set tight; the words around them are 0.41 to 0.52 em away. The run
 * builder's word gap (0.1 em) wrote « p e ut » and « êtr e ».
 *
 * THE BOUNDS ARE THE LINE'S, NOT THE RUN'S. A run edge says nothing: the producer may close a run anywhere. The gaps to
 * the glyphs just outside the run, on its baseline, bound the stretch, so a run « y a » between the touching letters of
 * « il » and « nous » keeps its spaces.
 */

import { collapseBlanks } from "doc-ir/internal";
import type { GlyphFragment } from "../extractor/glyph-positions";
import { findRunGlyphs, findTrackedWordGaps, type GlyphWindowOptions, type TrackedWordRules } from "../layout";
import type { PdfTextRun } from "../extractor/pdf-source";

/** The run builder's word gap, in em of the size: a COPY of `lines/rules.ts#PAGE_RUN_RULES` (`wordGapEm`). Only used to
 *  read the glyphs as the builder did; a reading that does not give the run's text back abstains, so a copy that drifts
 *  turns the repair off and changes nothing else. */
const RUN_WORD_GAP_EM = 0.1;

/** A tracked word: the same values as a cell's (`tables/render/cell-words.ts#TRACKED_WORD`, where they are measured): at
 *  least 2 gaps, each over 0.05 em and under 1 em, within 0.05 em of one another, bounded by gaps wider by more than
 *  0.05 em. Starting values to calibrate. */
const TRACKED_WORD: TrackedWordRules = { minGaps: 2, evenEm: 0.05, maxEm: 1 };

/** The window that finds the run's glyphs AND the nearest ones on each side: starts from 2 em before the run to 2 em
 *  past its end, on its baseline within a quarter em. Past 2 em a bound is wider than any tracking (`maxEm`) anyway. */
/** The most glyphs one baseline band may hold for a run to be re-read (`layout/glyph-window.ts#maxBandGlyphs`): a line
 *  holds a few hundred; past this the run keeps its text. Bound of the review of 12/12/2026, not a calibrated value. */
export const MAX_BAND_GLYPHS = 10_000;
const LINE_WINDOW: GlyphWindowOptions = {
  baselineEm: 0.25,
  anchor: "start",
  leftSlackEm: 2,
  rightTrimEm: -2,
  maxBandGlyphs: MAX_BAND_GLYPHS,
};

/** Which glyph starts belong to the run itself: the letter-spacing window (`./pdf-letter-spacing.ts#START_WINDOW`). */
const RUN_LEFT_SLACK_EM = 0.25;
const RUN_RIGHT_TRIM_EM = 0.1;

/** A one-character token beside another token: what a run reads of a word cut at its tracking. Only a filter, so that
 *  runs with no chance pay for no glyph lookup; the concordance decides. */
const CUT_TRACKED_PATTERN = /(?:^|\s)[\p{L}\p{N}]\s\S|\S\s[\p{L}\p{N}](?:\s|$)/u;

const isInk = (glyph: GlyphFragment): boolean => glyph.text.trim().length > 0 && glyph.width > 0;

/** The run's text, outer blanks left out, with the spaces of its tracked words removed, or `undefined` when it has none or the readings
 *  disagree. `byY`: the page's glyphs sorted by `y`, asked for only once the run passes the filter. */
export const readTrackedWordText = (run: PdfTextRun, byY: () => readonly GlyphFragment[]): string | undefined => {
  if (run.isRotated || !CUT_TRACKED_PATTERN.test(run.text)) return undefined;
  // The glyphs are compared to the run in NFKC, so the repair is NFKC too: a run whose own text is not (a ligature, a
  // full-width letter) would change more than its spaces, and abstains (review of 12/12/2026).
  const runText = collapseBlanks(run.text).trim();
  if (runText !== runText.normalize("NFKC")) return undefined;
  const em = Math.max(run.fontSize, 1);
  const line = findRunGlyphs(run, byY(), LINE_WINDOW);
  const isOwn = line.map(
    (glyph) => glyph.x >= run.x - RUN_LEFT_SLACK_EM * em && glyph.x < run.x + run.width - RUN_RIGHT_TRIM_EM * em,
  );
  const gaps = inkGaps(line);
  const isTracked = findTrackedWordGaps(gaps, TRACKED_WORD);
  const own = line.filter((_, i) => isOwn[i]);
  const firstInk = own.find(isInk);
  if (firstInk === undefined) return undefined;
  const builderSize = firstInk.height;
  // The run's own glyphs stand together in `line`, sorted by x; a glyph at no finite x would break that order and the
  // indices below, and the concordance with the run's text then abstains.
  const offset = isOwn.indexOf(true);
  const asBuilt = joinOwn(own, (i, gap) => gap > RUN_WORD_GAP_EM * builderSize);
  if (asBuilt.normalize("NFKC") !== runText) return undefined;
  const repaired = joinOwn(own, (i, gap) => gap > RUN_WORD_GAP_EM * builderSize && !isTracked[offset + i]);
  return repaired === asBuilt ? undefined : repaired.normalize("NFKC");
};

/** The gap after each glyph of `line` to the next, in em of the larger height; NaN unless both are ink. */
function inkGaps(line: readonly GlyphFragment[]): number[] {
  return line.map((glyph, i) => {
    const next = line[i + 1];
    if (next === undefined || !isInk(glyph) || !isInk(next)) return Number.NaN;
    const size = Math.max(glyph.height, next.height);
    return size > 0 ? (next.x - (glyph.x + glyph.width)) / size : Number.NaN;
  });
}

/** The run's own glyphs joined: one space where blanks separate two letters, or where `isWordGap(i, gap in points)`
 *  says so between glyph `i` and the next letter. */
function joinOwn(own: readonly GlyphFragment[], isWordGap: (i: number, gap: number) => boolean): string {
  let text = "";
  let lastInk: number | undefined;
  let hasBlank = false;
  own.forEach((glyph, i) => {
    if (!isInk(glyph)) {
      hasBlank = lastInk !== undefined;
      return;
    }
    if (lastInk !== undefined) {
      const previous = own[lastInk]!;
      const gap = glyph.x - (previous.x + previous.width);
      if (hasBlank || (lastInk === i - 1 && isWordGap(lastInk, gap))) text += " ";
    }
    text += glyph.text;
    lastInk = i;
    hasBlank = false;
  });
  return text;
}
