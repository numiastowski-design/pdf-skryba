/** An accent and the letter it sits on, read as ONE character (ISO 32000-1 §9.4.4 for the glyph positions this uses;
 *  Unicode Annex #15 for the normalisation).
 *  Decides: that a SPACING accent whose drawing really sits ON the next glyph, and only then, is replaced by the
 *  precomposed character — the accent's drawing disappears, the letter's slot carries the composed text, and nothing
 *  else moves; that a combination with no precomposed form is an ABSTENTION (both drawings kept), never a base
 *  character followed by a loose mark; that a dotless i or j gets its dot back first, since `ˆ` + `ı` must give `î`.
 *  WHY A GEOMETRIC GUARD AND NOT THE ORDER OF THE DRAWINGS: some documents paint a `´` BETWEEN two letters without
 *  covering either, and composing on the order alone turned « nature´s » into « natureś » — an INVENTED letter. An
 *  accent sitting on its letter has its centre within a few hundredths of an em of the letter's; a `´` between two
 *  letters is a third of an em away or more (`CENTRE_EM`).
 *  WHY IT EXISTS: TeX paints an accent as a glyph of its own, and the NFKC normalisation of the published text
 *  (`pdf-fonts/double-struck.ts#normalizeKeepingDoubleStruck`) decomposes a spacing acute (U+00B4) into a SPACE and
 *  U+0301, which put a real space inside the word (« donn ́ees ») and made every accented word unfindable. Acute,
 *  diaeresis, cedilla and macron decompose that way; grave and circumflex do not.
 *  NOT here: the glyph positions (`./glyph-positions.ts`), the runs and their thresholds (`./glyph-runs.ts`),
 *  the normalisation of the published text (`./pdf-source.ts`), the cells (`tables/render/cell-text.ts`, which reads these
 *  same glyphs and so gets the composed character too). */

import type { GlyphFragment } from "./glyph-positions";

/** The spacing accents a document paints as their own drawing, and the combining mark each one means (Unicode names).
 *  ASCII `^` and `~` are DELIBERATELY absent: they are real characters, which formulas and code write as such. */
const COMBINING_MARK_OF: ReadonlyMap<string, string> = new Map([
  ["´", "́"], // acute
  ["`", "̀"], // grave
  ["ˆ", "̂"], // circumflex
  ["˜", "̃"], // small tilde
  ["¯", "̄"], // macron
  ["˘", "̆"], // breve
  ["˙", "̇"], // dot above
  ["¨", "̈"], // diaeresis
  ["˚", "̊"], // ring above
  ["˝", "̋"], // double acute
  ["ˇ", "̌"], // caron
  ["¸", "̧"], // cedilla
  ["˛", "̨"], // ogonek
]);

/** A dotless i or j must get its dot back before composing: NFC on `ı` + U+0302 keeps two characters, and « connaître » stays unfindable. */
const DOTTED_FORM_OF: ReadonlyMap<string, string> = new Map([
  ["ı", "i"],
  ["ȷ", "j"],
]);

/** Horizontal distance between the two centres, over the letter's size, beyond which the accent is NOT on the letter.
 *  Starting value to calibrate between two measured populations: an accent on its letter, 0.041 em at worst; a `´`
 *  between two letters, 0.335 em at least. */
export const CENTRE_EM = 0.1;

/** How high above the letter's baseline the accent may be drawn, over the letter's size. Starting value to calibrate:
 *  TeX raises the accent of a CAPITAL by about 0.28 em — which is also why this cannot be done in `glyph-runs.ts`,
 *  whose baseline-shift threshold of 0.25 em would call it a new line. */
export const RAISE_EM = 0.5;

/** Float noise of a composed matrix, as `glyph-runs.ts` reads it: an exact zero would refuse an upright text obtained through a rotation. */
const SAME_RELATIVE = 1e-3;

/** Upright text: the matrix turns nothing. Read with a tolerance, never against an exact zero. */
const isUpright = (glyph: GlyphFragment): boolean =>
  Math.abs(glyph.matrix.b) < SAME_RELATIVE && Math.abs(glyph.matrix.c) < SAME_RELATIVE;

/** The horizontal centre of a glyph's advance. */
const horizontalCentreOf = (glyph: GlyphFragment): number => glyph.x + glyph.width / 2;

/** The one character an accent and the NEXT glyph paint together, or `undefined` when nothing says they belong to each other. */
function composeWithLetter(accent: GlyphFragment, letter: GlyphFragment | undefined): string | undefined {
  const mark = COMBINING_MARK_OF.get(accent.text);
  if (mark === undefined || letter === undefined || !/^\p{L}$/u.test(letter.text)) return undefined;
  if (accent.font !== letter.font || accent.height !== letter.height) return undefined;
  if (!isUpright(accent) || !isUpright(letter)) return undefined;
  if (Math.abs(horizontalCentreOf(accent) - horizontalCentreOf(letter)) > CENTRE_EM * letter.height) return undefined;
  if (Math.abs(accent.y - letter.y) > RAISE_EM * letter.height) return undefined;
  const text = `${DOTTED_FORM_OF.get(letter.text) ?? letter.text}${mark}`.normalize("NFC");
  // No precomposed form: we abstain rather than publish a base character trailed by a loose mark.
  return [...text].length === 1 ? text : undefined;
}

/** The page's glyphs with each accent folded into the letter it sits on. The letter's slot is kept — its position, its
 *  size, its run — so nothing downstream moves; only the accent's drawing goes. */
export function composeAccents(glyphs: readonly GlyphFragment[]): GlyphFragment[] {
  const composedGlyphs: GlyphFragment[] = [];
  for (let index = 0; index < glyphs.length; index += 1) {
    const accent = glyphs[index]!;
    const letter = glyphs[index + 1];
    const text = composeWithLetter(accent, letter);
    if (text === undefined) {
      composedGlyphs.push(accent);
      continue;
    }
    composedGlyphs.push({ ...letter!, text });
    index += 1;
  }
  return composedGlyphs;
}
