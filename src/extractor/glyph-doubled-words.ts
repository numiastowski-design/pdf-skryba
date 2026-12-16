/** A WORD PAINTED TWICE OVER ITSELF, at two sizes, is one word: the reader sees one marking, smudged.
 *  Decides: which text-showing operator's word is a second painting of an earlier one, and drops its glyphs, so that
 *  neither the published page nor the text control holds it twice.
 *  NOT here: one glyph painted twice at one size (`./glyph-double-draw.ts`, Poppler's rule, which compares glyphs of
 *  the SAME size: here the sizes differ, so the copies drift apart along the line), the same mark at the same point
 *  (`./glyph-overpaint.ts`). Called by: `./glyph-positions.ts#filterGlyphs`. Pure.
 *
 * THE CASE (family « doubled word », 16/12/2026). 06-homes p2 to p4: the footer's « OFFICIAL » is painted white at 12 pt
 * (x 275.81, 43.33 pt wide, baseline 21.48), then black at 9.96 pt (x 276.65, 40.92 pt wide, baseline 18.60), both
 * centred on the page: the page shows the two overlapping, one marking; we published « OFFICIAL OFFICIAL ». Poppler keeps
 * both too (`pdftotext` reads « OOFFFFIICCIIAALL »): its word rule wants 0.2 em across at most, these are 0.24 em apart.
 *
 * THE CONDITION, in measured facts, two readings that must agree:
 *  - the TEXT: the two operators show the same text, trimmed, of two characters at least, one a letter or a digit;
 *  - the GEOMETRY: upright, each on one baseline, their baselines less than `ACROSS_EM` of the smaller size apart, and
 *    the narrower one lying `OVERLAP_SHARE` or more inside the other along the line.
 * THE DECISION: the later painting's glyphs go; the first stays, so the reading order is the document's.
 *
 * ACROSS_EM, starting value to calibrate, 0.6 em (the value of `./glyph-double-draw.ts`), between two populations: the
 * doubled words, 0.24 em (06-homes) and the double strikes of the glyph rule, 0.05 to 0.5 em; and the same word on the
 * next line, 0.8 em at the tightest legible leading (« Exactly 8 pt » at 10 pt).
 * OVERLAP_SHARE, starting value to calibrate, 0.5, between two populations: the doubled words, 1.0 (06-homes, the
 * narrower wholly inside); and the same word twice on one line, 0, since text set over text cannot be read.
 * Written limit: a word split over two operators in one painting and not in the other is never compared (abstention,
 * bias « we publish »).
 * SPECIMENS, replayed on their page: `./pdf-text-in-excess.fixtures.test.ts#DOUBLED_WORD_SPECIMENS`. */
import type { GlyphFragment } from "./glyph-positions";

const ACROSS_EM = 0.6;
const OVERLAP_SHARE = 0.5;
/** Same baseline inside one word: float noise of composed matrices. */
const SAME_BASELINE = 1e-3;
/** The most words of one text kept for comparison: a page of one repeated label stays linear (cap against hostile
 *  input; a real page repeats a word a few dozen times). */
const MAX_WORDS_PER_TEXT = 32;
/** Two characters at least, one a letter or a digit. */
const COMPARED_TEXT = /^(?=.*[\p{L}\p{N}]).{2,}$/su;

/** One operator's word: where its glyphs start and end in `glyphs`, its box along the line, its baseline and size. */
interface Word {
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly left: number;
  readonly right: number;
  readonly baseline: number;
  readonly size: number;
}

const isUpright = (glyph: GlyphFragment): boolean =>
  Math.abs(glyph.matrix.b) <= SAME_BASELINE && Math.abs(glyph.matrix.c) <= SAME_BASELINE;

/** The word of `glyphs[start, end)`, or `undefined` when it is not one the rule compares. */
function readWord(glyphs: readonly GlyphFragment[], start: number, end: number): Word | undefined {
  const own = glyphs.slice(start, end);
  const text = own
    .map((glyph) => glyph.text)
    .join("")
    .trim();
  const baseline = own[0]!.y;
  if (
    !COMPARED_TEXT.test(text) ||
    own.some((glyph) => !isUpright(glyph) || Math.abs(glyph.y - baseline) > SAME_BASELINE)
  )
    return undefined;
  return {
    start,
    end,
    text,
    left: Math.min(...own.map((glyph) => glyph.x)),
    right: Math.max(...own.map((glyph) => glyph.x + glyph.width)),
    baseline,
    size: Math.max(...own.map((glyph) => glyph.height)),
  };
}

/** Is `later` a second painting of `first`? */
const isSecondPaintingOf = (later: Word, first: Word): boolean => {
  const narrower = Math.min(later.right - later.left, first.right - first.left);
  const overlap = Math.min(later.right, first.right) - Math.max(later.left, first.left);
  return (
    Math.abs(later.baseline - first.baseline) < ACROSS_EM * Math.min(later.size, first.size) &&
    narrower > 0 &&
    overlap >= OVERLAP_SHARE * narrower
  );
};

/** `glyphs` without the second painting of a word; the same array when nothing is doubled. */
export function dropDoubledWords(glyphs: GlyphFragment[]): GlyphFragment[] {
  const seen = new Map<string, Word[]>();
  const dropped: Word[] = [];
  let start = 0;
  for (let index = 1; index <= glyphs.length; index += 1) {
    if (index < glyphs.length && glyphs[index]!.runId === glyphs[start]!.runId) continue;
    const word = readWord(glyphs, start, index);
    start = index;
    if (word === undefined) continue;
    const earlier = seen.get(word.text) ?? [];
    if (earlier.some((first) => isSecondPaintingOf(word, first))) dropped.push(word);
    else if (earlier.length < MAX_WORDS_PER_TEXT) seen.set(word.text, [...earlier, word]);
  }
  if (dropped.length === 0) return glyphs;
  const gone = new Set(dropped.flatMap((word) => glyphs.slice(word.start, word.end)));
  return glyphs.filter((glyph) => !gone.has(glyph));
}
