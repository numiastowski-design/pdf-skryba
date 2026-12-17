/** The text runs (`PdfTextRun`) of a PDF page, built from OUR glyphs.
 *  Decides: how a run closes (font, size, baseline, step back, gap, marked content, form XObject) and gets a space (a
 *  blank glyph, or a gap over the word gap), and what a run carries (origin, width, size, font name, marked content).
 *  The distances, in em, are the CALLER's (`RunCutRules`, seal of the decoder stage of 11/12/2026): the page flow's are
 *  `lines/rules.ts#PAGE_RUN_RULES`, where they are reasoned; this file holds no layout threshold.
 *  NOT here: reading the operators (`extractor/glyph-positions.ts`), which glyphs a viewer shows (`readGlyphs`,
 *  `pdf-hidden-text.ts`), the weight of the font (`pdf-source.ts#resolveRunWeights`), nor what a line or a paragraph
 *  is (`pdf-lines.ts` and after). A page whose glyphs cannot be read keeps no run: `pdf-source.ts` reports it as unreadable.
 *
 * WHY FROM GLYPHS: a run assembled from the paint operators cuts a word in two at a change of font or between two glued
 * text-showing operators, and its second half gets a position from which `pdf-lines.ts#separatorBefore` sees a gap and
 * writes « é lectrique ». Our glyphs carry the right positions already.
 *
 * THE RULE.
 *  - A run closes on a change of `Tf` font, a change of stroking (fake bold), a change of size, a baseline shift (the text rise REMOVED), a step back or a
 *    gap past the caller's rules, a change of direction, and every marked-content or form XObject boundary
 *    (`GlyphFragment.section`).
 *  - Inside a run, ONE space is written for one or several blank glyphs, or for a gap past the caller's word gap.
 *  - A glyph outside the page's view box (the crop box within the media box, ISO 32000-1 §14.11.2) makes no run: a word
 *    that crosses the edge keeps its letters whose middle is inside. The glyphs themselves are not cut.
 *  - A LETTER run neither starts nor ends with a blank (its origin is the first letter, its width ends with the last):
 *    inside it a blank is spacing between two letters. Without this a block ends with a space, and a space and a gap
 *    make two.
 *  - Blanks that a cut separates from the letters on both sides (a font change, a gap, a new section) are ONE run of their
 *    own, text one space, at the first blank glyph. Dropped, they glued « Version 4Page 3 of 9 ». Never at the end of a
 *    line or of the page (nothing after them to separate), never two in a row, never inside a run.
 *  - The text goes through `normalize`, given by the caller (NFKC in `pdf-source.ts`).
 */

import {
  buildGlyphFragments,
  readGlyphs,
  type FontScaleOf,
  type GlyphFragment,
  type HidePolicy,
  type NamedOperator,
  type SymbolFontOf,
} from "./glyph-positions";
import { shouldDropModeHidden } from "./pdf-hidden-text";
import type { PdfTextRun } from "./pdf-source";
import { isWritingDirectionTurned } from "./text-writing-direction";

/** Where a run closes and where it gets a space, each in em of the size: a LAYOUT decision, the caller's (seal of the
 *  decoder stage, 11/12/2026: the page flow's values are `lines/rules.ts#PAGE_RUN_RULES`, the cells' turned words
 *  `tables/render/rules.ts#TURNED_WORD_RUN_RULES`); this file holds the mechanism only.
 *  Values handed in rather than a result handed back, on purpose (settings-as-data design, 11/12/2026): forming runs
 *  outside the decoder would keep each page's glyphs alive, which the decoder frees right after (`./pdf-source.ts`);
 *  a cut strategy called per glyph gives the same output at one call per glyph on the hot path. */
export interface RunCutRules {
  /** A baseline shift (text rise removed) above this × the size closes the run. */
  readonly baselineShiftEm: number;
  /** A step back above this × the size closes the run. */
  readonly stepBackEm: number;
  /** A gap above this × the size closes the run. */
  readonly runGapEm: number;
  /** A blank starting this × the size or more before the end of the previous letter is drawn over it (less is kerning
   *  or float noise: a blank that merely touches the letter is a space). */
  readonly overlapEm: number;
  /** A gap above this × the size, between two letters of a run, is a word break: one space is written. */
  readonly wordGapEm: number;
}
/** Two sizes, or two directions, closer than this are the same (float noise of composed matrices). */
const SAME_RELATIVE = 1e-3;

export interface GlyphRunOptions {
  /** The page's object id (`p<num>R<gen>`): a marked-content id is `<pageObjectId>_mc<n>`. Without it a run
   *  has no `markedContentId`. */
  pageObjectId?: string | undefined;
  /** The page's view box `[x0, y0, x1, y1]` (`page.visibleBox`); glyphs outside it make no run. Without it nothing is cut. */
  view?: readonly [number, number, number, number] | undefined;
  /** The Unicode normalisation (NFKC in `pdf-source.ts`). Without it the text stays as the glyphs gave it (ligatures already decomposed). */
  normalize?: ((text: string) => string) | undefined;
  /** Do two `Tf` keys name the SAME font object? A producer may declare one font under many resource names; a font is
   *  identified by its object, so `/F1` then `/F2` of one object is no change of font and must not cut a run. Without it, two different keys are two fonts. */
  sameFont?: ((a: string | undefined, b: string | undefined) => boolean) | undefined;
  /** Where a run closes and where it gets a space: the caller's rules, required (`RunCutRules`). */
  rules: RunCutRules;
}

/** A blank glyph is one whose TEXT is blank. Not `isSpace`: it is set from the character CODE (32), and a subset font can
 *  give that code to « » ». */
const isBlank = (glyph: GlyphFragment): boolean => glyph.text.trim() === "";

/** The unit vector of the glyph's own x axis in page space. */
function writingAxisOf(glyph: GlyphFragment): { x: number; y: number } {
  const length = Math.hypot(glyph.matrix.a, glyph.matrix.b);
  return length === 0 ? { x: 1, y: 0 } : { x: glyph.matrix.a / length, y: glyph.matrix.b / length };
}

/** A span of blank glyphs, first to last. */
interface BlankSpan {
  readonly first: GlyphFragment;
  readonly last: GlyphFragment;
}

/** The run being built. */
interface OpenRun {
  /** The first glyph that is not blank (a blank-only run has its first glyph). */
  first: GlyphFragment;
  axis: { x: number; y: number };
  size: number;
  text: string;
  /** Does the run hold a glyph that is not blank? */
  hasInk: boolean;
  /** The last glyph that is not blank, and its baseline. */
  lastInk: GlyphFragment;
  lastInkBase: { x: number; y: number };
  /** The last glyph of any kind: what the next glyph is compared with. */
  previous: GlyphFragment;
  /** The blank glyphs before the first letter, and those after the last: not in the text, kept for the blank run a cut leaves. */
  leadingBlanks: BlankSpan | undefined;
  trailingBlanks: BlankSpan | undefined;
  /** The fill colour all its letters share (`GlyphFragment.fillColour`); `null` once two of them differ. */
  colour: string | undefined | null;
}

/** The glyph's origin on its baseline: the text rise taken back out. */
const baselineOriginOf = (glyph: GlyphFragment): { x: number; y: number } => ({
  x: glyph.x - (glyph.rise?.x ?? 0),
  y: glyph.y - (glyph.rise?.y ?? 0),
});

/** A run opened on `glyph`: a letter run, or a run of blanks so far. */
function startRun(glyph: GlyphFragment, base: { x: number; y: number }): OpenRun {
  const isInk = !isBlank(glyph);
  return {
    first: glyph,
    axis: writingAxisOf(glyph),
    size: glyph.height,
    text: isInk ? glyph.text : "",
    hasInk: isInk,
    lastInk: glyph,
    lastInkBase: base,
    previous: glyph,
    leadingBlanks: isInk ? undefined : { first: glyph, last: glyph },
    trailingBlanks: undefined,
    colour: isInk ? glyph.fillColour : undefined,
  };
}

/** How a glyph relates to the run before it: it extends the run, cuts it on the same line, or starts a new line. */
type Cut = "same-run" | "cut" | "new-line";

/** What closes a run before `glyph`. The font, the section and the size are compared with the previous glyph; the GEOMETRY
 *  (gap, step back, baseline) is measured from the last glyph that is not blank, so that blank glyphs cannot hide a wide gap:
 *  a document pads « 002283 ··········· 3. » with ten space glyphs, none of them a gap. `base` is `glyph`'s baseline. */
function findCutBefore(
  run: OpenRun,
  glyph: GlyphFragment,
  base: { x: number; y: number },
  sameFont: NonNullable<GlyphRunOptions["sameFont"]>,
  rules: RunCutRules,
): { cut: Cut; gap: number } {
  const { previous } = run;
  if (isOffRunAxis(run, glyph)) return { cut: "cut", gap: 0 };
  const gap = alongFromLastInk(run, base) - run.lastInk.width;
  const across = acrossFromLastInk(run, base);
  // Font and size are read BEFORE the line change, so a smaller superscript raised 0.33 em is a cut, not a new line:
  // `hasEOL` is read downstream to join runs, and a superscript must not end its line. The blank run
  // is kept off a line change in `groupGlyphsIntoRuns` instead, by the baselines.
  if (
    !sameFont(glyph.font, previous.font) ||
    glyph.section !== previous.section ||
    glyph.isArtifact !== previous.isArtifact ||
    // A run's weight is read on its FIRST glyph (`pdf.ts#boldTestOf`): a stroked « Note: » glued to filled text in the
    // same font made the whole line bold (10-lpc p38-p39, 17/12/2026).
    glyph.isStroked !== previous.isStroked
  )
    return { cut: "cut", gap: 0 };
  if (Math.abs(glyph.height - run.size) > SAME_RELATIVE * Math.max(run.size, glyph.height) + 1e-9)
    return { cut: "cut", gap: 0 };
  if (Math.abs(across) > rules.baselineShiftEm * run.size) return { cut: "new-line", gap };
  if (gap < -rules.stepBackEm * run.size || gap > rules.runGapEm * run.size) return { cut: "cut", gap };
  return { cut: "same-run", gap };
}

/** Is the blank `glyph` drawn back over the last letter of the run (it starts before that letter ends, on its baseline)? Then it
 *  is no space: a producer may draw a blank over the « fi » ligature before « cheur », and a viewer shows « afficheur ». */
function overlapsLastInk(
  run: OpenRun,
  glyph: GlyphFragment,
  base: { x: number; y: number },
  rules: RunCutRules,
): boolean {
  if (!run.hasInk) return false;
  if (isOffRunAxis(run, glyph)) return false;
  if (Math.abs(acrossFromLastInk(run, base)) > rules.baselineShiftEm * run.size) return false;
  return alongFromLastInk(run, base) < run.lastInk.width - rules.overlapEm * run.size;
}

/** Does `glyph` write in another direction than the run, beyond float noise? */
function isOffRunAxis(run: OpenRun, glyph: GlyphFragment): boolean {
  const axis = writingAxisOf(glyph);
  return Math.abs(axis.x - run.axis.x) > SAME_RELATIVE || Math.abs(axis.y - run.axis.y) > SAME_RELATIVE;
}

/** How far a baseline point lies from the run's last letter along the run's axis. */
function alongFromLastInk(run: OpenRun, base: { x: number; y: number }): number {
  const dx = base.x - run.lastInkBase.x;
  const dy = base.y - run.lastInkBase.y;
  return dx * run.axis.x + dy * run.axis.y;
}

/** How far a baseline point lies from the run's last letter across the run's axis. */
function acrossFromLastInk(run: OpenRun, base: { x: number; y: number }): number {
  const dx = base.x - run.lastInkBase.x;
  const dy = base.y - run.lastInkBase.y;
  return -dx * run.axis.y + dy * run.axis.x;
}

/** Two letter runs on one baseline: the next run's first letter lies within the baseline-shift tolerance of the previous
 *  run's last letter, across the previous run's axis. */
function sharesBaseline(before: OpenRun, after: OpenRun, baselineShiftEm: number): boolean {
  const across = acrossFromLastInk(before, baselineOriginOf(after.first));
  return Math.abs(across) <= baselineShiftEm * Math.max(before.size, after.size);
}

/** Adds a glyph that stays in the run. */
function extendRun(
  run: OpenRun,
  glyph: GlyphFragment,
  base: { x: number; y: number },
  gap: number,
  wordGapEm: number,
): void {
  if (isBlank(glyph)) extendBlanks(run, glyph);
  else if (!run.hasInk) startLetters(run, glyph, base);
  else appendLetter(run, glyph, base, gap > wordGapEm * run.size);
  run.previous = glyph;
}

/** A blank joins the blanks before the first letter, or those after the last. */
function extendBlanks(run: OpenRun, glyph: GlyphFragment): void {
  if (run.hasInk) run.trailingBlanks = { first: run.trailingBlanks?.first ?? glyph, last: glyph };
  else run.leadingBlanks = { first: run.leadingBlanks?.first ?? glyph, last: glyph };
}

/** The first letter of a run that held blanks only so far: the run starts here. */
function startLetters(run: OpenRun, glyph: GlyphFragment, base: { x: number; y: number }): void {
  run.first = glyph;
  run.axis = writingAxisOf(glyph);
  run.size = glyph.height;
  run.text = glyph.text;
  run.hasInk = true;
  run.lastInk = glyph;
  run.lastInkBase = base;
  run.colour = glyph.fillColour;
}

/** One more letter: ONE space before it when blanks or a word gap separate it from the last letter. */
function appendLetter(run: OpenRun, glyph: GlyphFragment, base: { x: number; y: number }, isWordGap: boolean): void {
  if (run.trailingBlanks !== undefined || isWordGap) run.text += " ";
  run.text += glyph.text;
  run.trailingBlanks = undefined;
  run.lastInk = glyph;
  run.lastInkBase = base;
  if (run.colour !== glyph.fillColour) run.colour = null;
}

/** The span from the first blank of `a` to the last of `b`, either side possibly absent. */
function joinBlankSpans(a: BlankSpan | undefined, b: BlankSpan | undefined): BlankSpan | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return { first: a.first, last: b.last };
}

/** Does the glyph lie outside the page's view box: its MIDDLE before the left edge or past the right one, its origin
 *  past the bottom or top edge? Until 16/12/2026 its origin decided across too (pdf.js's filter), and a « T » set from
 *  0.24 pt before the right edge, 7.9 pt wide, was published where a viewer shows a sliver (06-homes p1, « The Housing
 *  and Regeneration Agency T »): a glyph mostly cut off is no letter a reader sees. */
const isOutsideView = (glyph: GlyphFragment, view: GlyphRunOptions["view"]): boolean => {
  if (view === undefined) return false;
  const middle = glyph.x + glyph.width / 2;
  return middle < view[0] || middle > view[2] || glyph.y < view[1] || glyph.y > view[3];
};

/** The glyphs in paint order → text runs. `glyphs` must be what a viewer shows (hidden ones already left out) and
 *  already merged for overpaint (`buildGlyphFragments`): an header painted four times is one run. */
export function groupGlyphsIntoRuns(glyphs: readonly GlyphFragment[], options: GlyphRunOptions): PdfTextRun[] {
  const runs: PdfTextRun[] = [];
  let open: OpenRun | undefined;
  // The blanks seen since the last letter run, to be written if a letter run follows on the same line.
  let pendingBlank: BlankSpan | undefined;
  // True until a letter run closes on the current line: a blank there has no letter before it.
  let isAtLineStart = true;
  // The last letter run written: a blank run needs the next letter run on its baseline.
  let lastLetter: OpenRun | undefined;

  /** A letter run closes: the blank run before it when one is due, then the run itself. */
  const closeLetterRun = (run: OpenRun, hasEOL: boolean): void => {
    // No blank across a line change that a font or size change hid from `findCutBefore` (« ab »
    // then a bold « cd » on the next line gave « ab  cd »): the two letter runs must share a baseline.
    const isOnSameLine = lastLetter !== undefined && sharesBaseline(lastLetter, run, rules.baselineShiftEm);
    const between = isAtLineStart || !isOnSameLine ? undefined : joinBlankSpans(pendingBlank, run.leadingBlanks);
    if (between !== undefined) runs.push(buildBlankRun(between, options));
    runs.push(buildTextRun(run, hasEOL, options));
    lastLetter = run;
    isAtLineStart = hasEOL;
    pendingBlank = hasEOL ? undefined : run.trailingBlanks;
  };

  /** A run of blanks closes: its blanks wait for the next letter run, unless the line ends. */
  const closeBlankRun = (run: OpenRun, hasEOL: boolean): void => {
    if (!isAtLineStart) pendingBlank = joinBlankSpans(pendingBlank, run.leadingBlanks);
    if (!hasEOL) return;
    isAtLineStart = true;
    pendingBlank = undefined;
  };

  const closeOpenRun = (hasEOL: boolean): void => {
    if (open === undefined) return;
    if (open.hasInk) closeLetterRun(open, hasEOL);
    else closeBlankRun(open, hasEOL);
    open = undefined;
  };

  const { view } = options;
  const sameFont = options.sameFont ?? ((a, b) => a === b);
  const { rules } = options;
  for (const glyph of glyphs) {
    if (isOutsideView(glyph, view)) continue;

    const base = baselineOriginOf(glyph);
    if (open === undefined) {
      open = startRun(glyph, base);
      continue;
    }
    const isOverlappingBlank = isBlank(glyph) && overlapsLastInk(open, glyph, base, rules);
    const { cut, gap } = findCutBefore(open, glyph, base, sameFont, rules);
    if (cut !== "same-run") {
      closeOpenRun(cut === "new-line");
      open = startRun(glyph, base);
      // The cut stays (the step back is real), but the blank is no space: it leads nothing and feeds no blank run.
      if (isOverlappingBlank) open.leadingBlanks = undefined;
      continue;
    }
    if (isOverlappingBlank) continue;
    extendRun(open, glyph, base, gap, rules.wordGapEm);
  }
  closeOpenRun(false);
  return runs;
}

/** The one space between two letter runs a cut separates: at the first blank glyph, as wide as the blanks, in their font. */
function buildBlankRun({ first, last }: BlankSpan, options: GlyphRunOptions): PdfTextRun {
  return buildTextRun(
    {
      first,
      lastInk: last,
      axis: writingAxisOf(first),
      size: first.height,
      text: " ",
      lastInkBase: baselineOriginOf(last),
    },
    false,
    options,
  );
}

/** A SHEAR OF THE TEXT MATRIX IS AN ITALIC THE PDF DECLARES BY ITS GEOMETRY: a caption may be set in the same font as the
 *  rest, leaned by the matrix (c = 1.55 for d = 8, tan 11°). A rotation leans too, but with b ≠ 0; a shear keeps b at
 *  zero. Below `MIN_ITALIC_SHEAR` the lean is float noise. */

export const MIN_ITALIC_SHEAR = 0.05;

/** Is the matrix a shear without a rotation (an italic declared by geometry)? */
const isShearedItalic = (m: { b: number; c: number; d: number }): boolean =>
  Math.abs(m.b) < MIN_ITALIC_SHEAR * Math.abs(m.d) && Math.abs(m.c) >= MIN_ITALIC_SHEAR * Math.abs(m.d);

/** The text run of a closed run: origin and matrix of its first glyph, width to the end of its last letter. */
function buildTextRun(
  open: Pick<OpenRun, "first" | "lastInk" | "axis" | "size" | "text" | "lastInkBase"> &
    Partial<Pick<OpenRun, "colour">>,
  hasEOL: boolean,
  { pageObjectId, normalize }: GlyphRunOptions,
): PdfTextRun {
  const { first, lastInk, axis } = open;
  const firstBase = baselineOriginOf(first);
  const along = (open.lastInkBase.x - firstBase.x) * axis.x + (open.lastInkBase.y - firstBase.y) * axis.y;
  return {
    text: normalize === undefined ? open.text : normalize(open.text),
    x: first.x,
    y: first.y,
    width: Math.max(0, along + lastInk.width),
    height: open.size,
    fontSize: open.size,
    matrix: first.matrix,
    fontId: first.font === undefined || first.font === "" ? undefined : first.font,
    // Resolved by `pdf-source.ts#resolveRunWeights`, once the font objects exist.
    weight: "unknown",
    isItalic: isShearedItalic(first.matrix),
    isRotated: isWritingDirectionTurned(first.matrix),
    hasEOL,
    markedContentId:
      first.mcid !== undefined && pageObjectId !== undefined ? `${pageObjectId}_mc${first.mcid}` : undefined,
    isArtifact: first.isArtifact === true,
    ...(typeof open.colour === "string" ? { color: open.colour } : {}),
    paintedAt: first.runId,
  };
}

/** The runs of ONE page's operators, hidden glyphs left out (a layer switched off is shown: no configuration here).
 *  What `pdf-source.ts` does with glyphs it already built is `groupGlyphsIntoRuns`; this is the whole path from operators, for
 *  tests and probes. */
export function readRunsFromOperators(
  ops: readonly NamedOperator[],
  options: GlyphRunOptions & { hide?: HidePolicy; fontScaleOf?: FontScaleOf; symbolFontOf?: SymbolFontOf },
): PdfTextRun[] {
  const hide: HidePolicy = options.hide ?? {
    isLayerVisible: () => true,
    shouldDropModeHidden: shouldDropModeHidden(readGlyphs(ops, () => true, options.fontScaleOf, options.symbolFontOf)),
  };
  return groupGlyphsIntoRuns(buildGlyphFragments(ops, hide, options.fontScaleOf, options.symbolFontOf), options);
}
