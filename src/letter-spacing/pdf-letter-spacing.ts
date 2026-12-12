/** The text of a run that came out letter-spaced (« L I V R E T ») taken back from the glyphs at the same place, when
 *  both readings agree on the letters.
 *  NOT here: reading the runs or the glyphs (`extractor/pdf-source.ts`, `extractor/glyph-positions.ts`), a table cell's
 *  text, which is already built from the glyphs (`tables/render/cell-text.ts`), nor the conservation check.
 *  A module of its own since 11/12/2026 (moved from `extractor/`): a repair of the runs' text before any family reads
 *  them, which no family owns; its pattern and its glyph window are its own.
 *
 * THE DEFECT. A design tool may write « LIVRET » one glyph per `Tj`, a quarter of an em apart. A reading that takes
 * each gap for a space hands back « L I V R E T », which a search for « livret » does not find. The glyphs, rebuilt
 * from the content stream, carry the letters and only the document's real spaces.
 *
 * THE RULE. Outside a table, a letter-spaced run takes the glyphs' text ONLY if both readings hold the same characters
 * once every space is removed. Otherwise we abstain and the run keeps its own text. A document that spaces its own
 * letters with real space glyphs (« V I N E T I A ») reads the same both ways: nothing moves.
 *
 * A RUN THAT ALSO HOLDS A WORD abstains: in « Chapitre S T A M P S » with no real space glyph, the glyphs read
 * « ChapitreSTAMPS » and nothing tells the word boundary from a letter gap. Every token of the run must be a single
 * character.
 *
 * REMAINING LIMIT, not guarded: a document that letter-spaces WITHOUT a real space glyph between its words would come
 * out glued (« LIVRETD’ACCUEIL »). Only a limit on the gap between glyphs would tell, and that is a threshold with no
 * population to calibrate it on.
 */

import { collapseBlanks } from "doc-ir/internal";
import type { GlyphFragment } from "../extractor/glyph-positions";
import { findRunGlyphs, sortByBaseline, type GlyphWindowOptions } from "../layout";
import type { PdfTextRun } from "../extractor/pdf-source";
import { MAX_BAND_GLYPHS, readTrackedWordText } from "./tracked-word-runs";

/** The window of letter-spacing (`layout/glyph-window.ts`): the glyph start from 0.25 em before the run to 0.1 em
 *  before its end, on the run's baseline within a quarter em. Moved from `extractor/glyph-window.ts` on 11/12/2026, now
 *  this module's own (the baseline reach copied that day from the same file, where the links' window shared it). */
const START_WINDOW: GlyphWindowOptions = {
  baselineEm: 0.25,
  anchor: "start",
  leftSlackEm: 0.25,
  rightTrimEm: 0.1,
  maxBandGlyphs: MAX_BAND_GLYPHS,
};

/** At least four single characters in a row, one space apart: what a run reads of a letter-spaced word. Value from the
 *  diagnosis (« S T A M P S », « P a g e »), not calibrated: only the concordance below decides. */
const LETTER_SPACED_PATTERN = /(?:(?<![\p{L}\p{N}])[\p{L}\p{N}’'] ){3,}[\p{L}\p{N}’'](?![\p{L}\p{N}])/u;

/** The text with every white space removed. */
const removeSpaces = (text: string): string => text.replace(/\s+/gu, "");

/** `computeRespacedText` over glyphs sorted by `y` lazily:
 `byY` is only called once a run passes the guards, so only a page
 *  with a letter-spaced run pays for the sort, and `respaceLetterSpacedRuns` pays it once per page. */
const readRespacedText = (run: PdfTextRun, byY: () => readonly GlyphFragment[]): string | undefined => {
  if (run.isRotated || !LETTER_SPACED_PATTERN.test(run.text)) return undefined;
  if (run.text.split(/\s+/u).some((token) => [...token].length > 1)) return undefined;
  // Space glyphs stay (word cuts) and the glyph START decides: see `glyph-window.ts` for why this differs from links.
  const glyphText = collapseBlanks(
    findRunGlyphs(run, byY(), START_WINDOW)
      .map((glyph) => glyph.text)
      .join(""),
  );
  if (glyphText.length === 0 || removeSpaces(glyphText) !== removeSpaces(run.text)) return undefined;
  const text = keepOuterBlanks(run.text, glyphText);
  return text === run.text ? undefined : text;
};

/** `inner` between the blanks that lead and trail `original`. */
const keepOuterBlanks = (original: string, inner: string): string =>
  `${original.slice(0, original.length - original.trimStart().length)}${inner}${original.slice(original.trimEnd().length)}`;

/** The run's text with its tracked words joined (`./tracked-word-runs.ts`), its outer blanks kept. */
const readTrackedText = (run: PdfTextRun, byY: () => readonly GlyphFragment[]): string | undefined => {
  const inner = readTrackedWordText(run, byY);
  return inner === undefined ? undefined : keepOuterBlanks(run.text, inner);
};

/** The glyphs' text for `run`, or `undefined` when the run is not letter-spaced
 *  or the two readings disagree. */
export const computeRespacedText = (run: PdfTextRun, glyphs: readonly GlyphFragment[]): string | undefined =>
  readRespacedText(run, () => sortByBaseline(glyphs));

/** A page's runs, each letter-spaced one, or one holding a tracked word (`./tracked-word-runs.ts`), replaced by a copy
 *  carrying the glyphs' text; every other run is the same object. `onRespaced` hears each
 *  copy with its source run. */
export const respaceLetterSpacedRuns = (
  runs: readonly PdfTextRun[],
  glyphs: readonly GlyphFragment[],
  onRespaced: (copy: PdfTextRun, source: PdfTextRun) => void = () => undefined,
): PdfTextRun[] => {
  let sorted: GlyphFragment[] | undefined;
  const byY = (): GlyphFragment[] => (sorted ??= sortByBaseline(glyphs));
  return runs.map((run) => {
    const text = readRespacedText(run, byY) ?? readTrackedText(run, byY);
    if (text === undefined) return run;
    const copy = { ...run, text, isLetterSpaced: true as const };
    onRespaced(copy, run);
    return copy;
  });
};
