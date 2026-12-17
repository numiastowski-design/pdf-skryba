/** FAMILY « DIAGONAL WATERMARK »: a word drawn across the page in big letter shapes, each letter one fill, the letters a
 *  staircase (each one starts inside the previous one's box, to its right and above or below it), all of one colour.
 *  38-SOP (« WITHDRAWN » in grey, every page): its letters crossed the white between the two contact blocks of p7, and
 *  the general search found no column there; the two blocks were read across, line by line. The owner, 17/12/2026: two
 *  blocks side by side, each whole.
 *  Decides: which marks of a page are such a word; they are no wall of the columns (they are drawn under the text and
 *  separate nothing). NOT here: the column rules (`../page-columns.ts`), the caller (`../pdf-page-columns.ts#pageColumnsOf`).
 *  Specimens (17/12/2026): `pdf/38-SOP-Video-Appraisals-Word365.pdf` p1 to p9, nine letters #c0c0c0, 59 to 99 pt.
 *  Measured on the fixture PDFs the same day: the longest such staircase outside 38-SOP holds four fills
 *  (`06-sshrcs` p60, a chart, #595959), then three (`05-libya` p3, `06-sshrcs` p90). */

/** Starting values to calibrate. A letter of the word is at least this many points on its short side (38-SOP's: 59 to
 *  99 pt; body text is drawn as text, not fills). */
const MIN_LETTER_PT = 20;
/** The staircase holds at least this many letters of one colour: 38-SOP 9, every other staircase of the fixtures 4 or
 *  fewer. */
const MIN_LETTERS = 6;

/** Bound: past this many big fills of one colour, the colour is no word (a hostile page could hand thousands); its
 *  fills are kept as they are. */
const MAX_LETTERS = 400;

interface Mark {
  kind: "fill" | "stroke" | "image";
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  color?: string;
}

/** Whether `next` is the step after `last` going right, rising (`rising`) or falling. */
const isStep = (last: Mark, next: Mark, rising: boolean): boolean =>
  next.xMin > last.xMin &&
  next.xMin < last.xMax &&
  (rising ? next.yMin > last.yMin && next.yMin < last.yMax : next.yMax < last.yMax && next.yMax > last.yMin);

/** The longest staircase starting at `letters[from]`, greedy to the right. */
function staircase(letters: readonly Mark[], from: number, rising: boolean): Mark[] {
  const chain = [letters[from]!];
  for (let index = from + 1; index < letters.length; index += 1)
    if (isStep(chain[chain.length - 1]!, letters[index]!, rising)) chain.push(letters[index]!);
  return chain;
}

/** The page's marks without the letters of a diagonal watermark. Bounded: quadratic in the big fills of one colour,
 *  at most `MAX_LETTERS` of them. */
export function withoutDiagonalWatermark<M extends Mark>(marks: readonly M[]): M[] {
  const byColour = new Map<string, Mark[]>();
  for (const mark of marks) {
    if (mark.kind !== "fill" || mark.color === undefined) continue;
    if (Math.min(mark.xMax - mark.xMin, mark.yMax - mark.yMin) < MIN_LETTER_PT) continue;
    const same = byColour.get(mark.color);
    if (same === undefined) byColour.set(mark.color, [mark]);
    else same.push(mark);
  }
  const dropped = new Set<Mark>();
  for (const letters of byColour.values()) {
    if (letters.length < MIN_LETTERS || letters.length > MAX_LETTERS) continue;
    letters.sort((a, b) => a.xMin - b.xMin);
    for (const rising of [true, false])
      for (let from = 0; from < letters.length; from += 1) {
        const chain = staircase(letters, from, rising);
        if (chain.length >= MIN_LETTERS) for (const letter of chain) dropped.add(letter);
      }
  }
  return dropped.size === 0 ? [...marks] : marks.filter((mark) => !dropped.has(mark));
}
