/** FAMILY « DIAGONAL WATERMARK »: a word drawn across the page in big letter shapes, each letter one fill, the letters a
 *  staircase (each one starts inside the previous one's box, to its right and above or below it), all of one colour.
 *  38-SOP (« WITHDRAWN » in grey, every page): its letters crossed the white between the two contact blocks of p7, and
 *  the general search found no column there; the two blocks were read across, line by line. The owner, 17/12/2026: two
 *  blocks side by side, each whole.
 *  Decides: which marks of a page are such a word; they are no wall of the columns (they are drawn under the text and
 *  separate nothing). NOT here: the column rules (`../page-columns.ts`), the caller (`../pdf-page-columns.ts#pageColumnsOf`),
 *  and what the letters spell, published at the top of the page since 18/12/2026 (`extractor/pdf-watermark-word.ts`).
 *  Specimens (17/12/2026, `DIAGONAL_WATERMARK.specimens`): `pdf/38-SOP-Video-Appraisals-Word365.pdf` p1 to p9, nine
 *  letters #c0c0c0, 59 to 99 pt.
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
function staircase<M extends Mark>(letters: readonly M[], from: number, rising: boolean): M[] {
  const chain = [letters[from]!];
  for (let index = from + 1; index < letters.length; index += 1)
    if (isStep(chain[chain.length - 1]!, letters[index]!, rising)) chain.push(letters[index]!);
  return chain;
}

/** What is measured on one staircase of big fills of one colour, nothing more: the family is written in these facts
 *  only. */
export interface StaircaseFacts {
  /** The big fills of its colour on the page (at least `MIN_LETTER_PT` on their short side). */
  readonly letters: number;
  /** The fills of the staircase. */
  readonly steps: number;
  /** It climbs to the right; false, it falls. */
  readonly rising: boolean;
}

/** A page where the word was drawn: it must be no wall of the columns. */
export interface WatermarkSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1. */
  readonly page: number;
  readonly date: string;
  readonly why: string;
}

const SOP = "pdf/38-SOP-Video-Appraisals-Word365.pdf";

export const DIAGONAL_WATERMARK = {
  name: "diagonal watermark",
  /** What the family decides when it applies: the staircase's fills are no wall of the columns. */
  decision: "no wall of the columns",
  applies: (facts: StaircaseFacts): boolean => facts.steps >= MIN_LETTERS,
  specimens: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((page): WatermarkSpecimen => ({
    file: SOP,
    page,
    date: "2026-12-17",
    why:
      page === 7
        ? "the owner: the letters crossed the white between the two contact blocks, read across line by line"
        : "« WITHDRAWN » drawn across the page, nine grey letters",
  })) as readonly WatermarkSpecimen[],
};

/** The staircases of letters a page holds, by colour: those the family applies to, and whether they are every big fill
 *  of their colour. Bounded: quadratic in the big fills of one colour, at most `MAX_LETTERS` of them. */
function staircasesOf<M extends Mark>(marks: readonly M[]): { letters: Set<M>; isWhole: boolean }[] {
  const byColour = new Map<string, M[]>();
  for (const mark of marks) {
    if (mark.kind !== "fill" || mark.color === undefined) continue;
    if (Math.min(mark.xMax - mark.xMin, mark.yMax - mark.yMin) < MIN_LETTER_PT) continue;
    const same = byColour.get(mark.color);
    if (same === undefined) byColour.set(mark.color, [mark]);
    else same.push(mark);
  }
  const found: { letters: Set<M>; isWhole: boolean }[] = [];
  for (const fills of byColour.values()) {
    // Fewer letters than a word holds: no staircase can be one, none is measured.
    if (fills.length < MIN_LETTERS || fills.length > MAX_LETTERS) continue;
    fills.sort((a, b) => a.xMin - b.xMin);
    const letters = new Set<M>();
    for (const rising of [true, false])
      for (let from = 0; from < fills.length; from += 1) {
        const chain = staircase(fills, from, rising);
        if (DIAGONAL_WATERMARK.applies({ letters: fills.length, steps: chain.length, rising }))
          for (const letter of chain) letters.add(letter);
      }
    if (letters.size > 0) found.push({ letters, isWhole: letters.size === fills.length });
  }
  return found;
}

/** The page's marks without the letters of a diagonal watermark. */
export function withoutDiagonalWatermark<M extends Mark>(marks: readonly M[]): M[] {
  const staircases = staircasesOf(marks);
  return staircases.length === 0
    ? [...marks]
    : marks.filter((mark) => !staircases.some(({ letters }) => letters.has(mark)));
}

/** The letters of the page's diagonal watermark, for whoever reads the word they spell: `undefined` without one, with
 *  two, or when its colour paints other big shapes (a part of the word could be taken for the whole). */
export function diagonalWatermarkOf<M extends Mark>(marks: readonly M[]): M[] | undefined {
  const staircases = staircasesOf(marks);
  return staircases.length === 1 && staircases[0]!.isWhole ? [...staircases[0]!.letters] : undefined;
}
