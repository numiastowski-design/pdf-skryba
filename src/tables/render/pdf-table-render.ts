/** One detected grid turned into a table block, its empty columns dropped — into its cells' blocks, flat, when it has one
 *  content column (`flatOneColumnRegion`) — or nothing at all when its content does not fit the grid or the two readings
 *  of its merges disagree. Also WHERE an image sits among the paragraphs of its cell (`computeImageFrontier`): an image that
 *  covers several of them passes before the block instead of cutting it. Holds `JOIN_CELL_LINES`, the one switch that
 *  turns cell line joining off. Also cuts a cell's text into links and raised calls (`cellInlines`) and records the
 *  paintings a collapsed table removes (`recordCollapsedPaintings`, for the conservation check).
 *  NOT here: how a grid is found (`../detect/`, `../detect/pdf-table-detector.ts`), where a cell's paragraphs
 *  begin and end (`./pdf-cell-paragraphs.ts`), the prose around the table (`extractor/pdf-page-tables.ts`), nor a
 *  table continued on the next page (tables are not joined across pages).
 *  Called by: the page tables (`extractor/pdf-page-tables.ts`), through `../index.ts`. */

import type { Inline, IRBlock } from "doc-ir";
import { measureCellPadding, recomposeCellText } from "./cell-text";
import type { Fragment, MergedCell, MergeMap, TableGrid } from "doc-ir/internal";
import { assignFragmentsToCells } from "../detect/fragment-cells";
import { findDominantTextSize } from "../../layout";
import { SIZE_STEP_PT } from "../rules";
import { computeImageFrontier as sharedImageFrontier } from "../../images";
import { countHeaderRows } from "../detect/merged-cells";
import { joinCutUrlRows } from "./pdf-row-url-join";
import type { GlyphFragment } from "../../extractor/glyph-positions";
import { gatherRotatedWords } from "./pdf-rotated-words";
import { cellTextBlocks } from "./pdf-cell-lists";
import { joinCellLines } from "./pdf-cell-paragraphs";
import { fillBetween } from "../../links";
import { familyDecision, gridFactsOf, type RowRuling } from "../families";

const SPACE = /\s/u;

/**
 * A cell paragraph's inlines, cut at its links and its raised calls. The links are the ones `links/pdf-links.ts` tied to the
 * GLYPHS (`hrefOf`), the calls the ones the lines read as raised (`raised`, `./cell-text.ts#CellLine.raised`), never
 * a second geometry: each non-space character of `text` is led back to the glyph that paints it by ORDER alone —
 * `fragments` are the paragraph's glyphs in reading order, and `text` is their texts joined, whitespace aside
 * (`CellLine.fragments`). A space or punctuation between two characters of the same link takes it (rule 4,
 * `fillBetween`), except the cell's line break. A `sup` is never filled across a space: a space is plain.
 * Abstention: the two readings disagree (a character that is not the next glyph's) → one plain inline.
 */
const cellInlines = (
  text: string,
  fragments: readonly Fragment[] | undefined,
  hrefOf: ReadonlyMap<Fragment, string>,
  raised?: ReadonlySet<Fragment>,
): Inline[] => {
  const hasRaised =
    raised !== undefined && fragments !== undefined && fragments.some((fragment) => raised.has(fragment));
  if (
    fragments === undefined ||
    (!hasRaised && (hrefOf.size === 0 || !fragments.some((fragment) => hrefOf.has(fragment))))
  )
    return [{ text }];
  const painted = paintedCharacters(fragments, hrefOf, raised);
  const targets: string[] = [];
  const linkAt: (number | undefined)[] = new Array<number | undefined>(text.length).fill(undefined);
  const supAt: boolean[] = new Array<boolean>(text.length).fill(false);
  let next = 0;
  for (let at = 0; at < text.length;) {
    const char = String.fromCodePoint(text.codePointAt(at)!);
    if (!SPACE.test(char)) {
      const glyph = painted[next++];
      if (glyph === undefined || glyph.char !== char) return [{ text }];
      if (glyph.href !== undefined) {
        let target = targets.indexOf(glyph.href);
        if (target < 0) target = targets.push(glyph.href) - 1;
        linkAt.fill(target, at, at + char.length);
      }
      if (glyph.sup) supAt.fill(true, at, at + char.length);
    }
    at += char.length;
  }
  if (next !== painted.length) return [{ text }];
  fillBetween(text, linkAt, (target) => targets[target]!);
  // A line break never carries a link: no link wraps a line break, and a link split by one is two links with the same
  // target, as in the page flow when the lines differ.
  for (let at = 0; at < text.length; at++) if (text[at] === "\n") linkAt[at] = undefined;
  return inlinesOfCharacters(text, linkAt, targets, supAt);
};

/** The non-space characters the fragments paint, in reading order, each with the link and the raised call of its
 *  glyph. */
const paintedCharacters = (
  fragments: readonly Fragment[],
  hrefOf: ReadonlyMap<Fragment, string>,
  raised: ReadonlySet<Fragment> | undefined,
): { char: string; href: string | undefined; sup: boolean }[] => {
  const painted: { char: string; href: string | undefined; sup: boolean }[] = [];
  for (const fragment of fragments) {
    for (const char of fragment.text)
      if (!SPACE.test(char)) painted.push({ char, href: hrefOf.get(fragment), sup: raised?.has(fragment) === true });
  }
  return painted;
};

/** The text cut into inlines where its link target or its raised call changes. */
const inlinesOfCharacters = (
  text: string,
  linkAt: readonly (number | undefined)[],
  targets: readonly string[],
  supAt: readonly boolean[],
): Inline[] => {
  const inlines: Inline[] = [];
  let lastSup = false;
  for (let at = 0; at < text.length; at++) {
    const href = linkAt[at] === undefined ? undefined : targets[linkAt[at]!];
    const sup = supAt[at]!;
    const last = inlines[inlines.length - 1];
    if (last !== undefined && last.href === href && lastSup === sup) last.text += text[at]!;
    else
      inlines.push({
        text: text[at]!,
        ...(href !== undefined ? { href } : {}),
        ...(sup ? { marks: ["sup" as const] } : {}),
      });
    lastSup = sup;
  }
  return inlines;
};

/** The REAL cells of a row: those the merge map makes START there, with the fragments of all the boxes they cover,
 *  concatenated in reading order. Without a map, each box is its own cell.
 *
 *  A row COVERED by a merge coming from above therefore does not emit the cell that covers it: it is the filter on
 *  `cell.row` that expresses this, and it is what `rowspan` asks for.
 *
 *  INVARIANT: a box belongs to ONE merge, and its text is published once. Two merges that overlap would each collect the
 *  boxes they cover, so a shared box would come out twice — invented words. `ownerAt` already says which merge owns each
 *  box: it is read below, and `pdf-table-overlapping-merges.test.ts` holds it. */
export function collectRowCells<T>(
  byCase: readonly T[][][],
  rowIndex: number,
  merge: MergeMap | undefined,
): { fragments: T[]; cell: MergedCell }[] {
  if (merge === undefined) {
    return (byCase[rowIndex] ?? []).map((fragments, col) => ({
      fragments,
      cell: { row: rowIndex, col, colspan: 1, rowspan: 1 },
    }));
  }
  return merge.cells
    .filter((cell) => cell.row === rowIndex)
    .map((cell) => {
      const fragments: T[] = [];
      // The merge owner is read ONCE: it does not change from one box to another.
      const owner = merge.ownerAt[cell.row]?.[cell.col];
      for (let row = cell.row; row < cell.row + cell.rowspan; row++) {
        for (let col = cell.col; col < cell.col + cell.colspan; col++) {
          // A BOX BELONGS TO ONE MERGE ONLY: the merge map says who owns each box (`ownerAt`), instead of letting two
          // cells help themselves.
          if (merge.ownerAt[row]?.[col] !== owner) continue;
          fragments.push(...(byCase[row]?.[col] ?? []));
        }
      }
      return { fragments, cell };
    });
}

/*
 * NO COLOUR BAR IS PUBLISHED. A bar is not text: no search reads it, so it serves neither fidelity to the text nor
 * search, and as decoration it harms (a line under each heading, a band alone on its line).
 *
 * THE DISCRIMINANT WAS LOOKED FOR AND DOES NOT EXIST: « a bar alone on its line », « a bar alone in its cell » and the
 * colour each keep decorations or drop data. When the discriminant is not defined, we do not decide: we remove
 * everything.
 *
 * THE LOSS, ACCEPTED AND WRITTEN: a bar that represents a grade disappears. The TEXT of its row stays whole. It is a
 * colour that is lost, not a word. A cell on a coloured disc comes out as TEXT, like any other.
 */

/** A large image of the page, not read yet, as a table cell receives it. */
export interface CellImage {
  top: number;
  bottom: number;
  xMin: number;
  xMax: number;
  read: () => IRBlock[] | undefined;
}

/** The images of each REAL cell, keyed `row,col` of the cell's first box: the box holding the image's centre, then the
 *  merged cell that owns that box. */
function imagesPerCell(
  images: readonly CellImage[],
  grid: TableGrid,
  merge: MergeMap | undefined,
): Map<string, CellImage[]> {
  const rows = grid.rowBoundaries;
  const cols = grid.colBoundaries;
  const out = new Map<string, CellImage[]>();
  for (const image of images) {
    const y = (image.top + image.bottom) / 2;
    const x = (image.xMin + image.xMax) / 2;
    const row = Math.max(
      0,
      Math.min(rows.length - 2, rows.findIndex((_, index) => index > 0 && y >= rows[index]!) - 1),
    );
    const col = Math.max(
      0,
      Math.min(cols.length - 2, cols.findIndex((_, index) => index > 0 && x <= cols[index]!) - 1),
    );
    // A box the merge map gives no owner is its own cell, as `collectRowCells` reads a map without one.
    const ownerIndex = merge?.ownerAt[row]?.[col];
    const owner = (ownerIndex === undefined ? undefined : merge?.cells[ownerIndex]) ?? { row, col };
    const key = `${owner.row},${owner.col}`;
    // Pushed in place: a spread would copy the cell's list at every image, squared in the images of one cell.
    const cellImages = out.get(key);
    if (cellImages === undefined) out.set(key, [image]);
    else cellImages.push(image);
  }
  return out;
}

/**
 * THE CELL LINE JOIN, KEPT BEHIND ONE SWITCH.
 *
 * Set this to `false` and a cell's lines are NEVER joined: every line the PDF drew keeps its own break, and
 * `cellParagraphs` separates them with a line break inside one paragraph. Nothing else has to change — no other call
 * site, no option. A caller that caches rendered pages must render them again when it flips.
 *
 * WHY THE SWITCH EXISTS RATHER THAN A DELETION. The join is RIGHT: it does not glue two texts that must stay apart. But
 * it does LITTLE, because only a line that reaches the cell's DRAWN right edge is joined; and the few lines it joins make
 * the published line lengths UNEVEN — a few long lines among lines that kept the PDF's own break. Whether the join earns
 * the uneven lines is an open question, answered by looking at real documents. Flipping this constant IS the experiment.
 */
const JOIN_CELL_LINES = true;

/**
 * AN IMAGE WHOSE CENTRE IS IN A CELL IS PUBLISHED IN THAT CELL, among its text lines by height: before the first line
 * whose middle lies below the image's centre — the median rule of the page flow (`images/pdf-region-order.ts`). The text keeps
 * its own order; images meeting at the same place go top to bottom, then left to right. An unreadable image leaves
 * nothing. Mutates `blocks`, whose paragraphs `lines` describes one to one.
 *
 * AN IMAGE BESIDE A BLOCK OF TEXT IS NOT INSERTED INTO IT: it goes before that block, `computeImageFrontier`. The cell path
 * carries the rule because a page laid out as one framed cell places its images HERE, never through
 * `interleaveRegions`.
 */
function placeCellImages(blocks: IRBlock[], lines: readonly CellParagraphBox[], images: readonly CellImage[]): void {
  const sorted = [...images].sort((a, b) => b.top + b.bottom - (a.top + a.bottom) || a.xMin - b.xMin);
  const texts = blocks.splice(0, blocks.length);
  let next = 0;
  for (const image of sorted) {
    const frontier = imageFrontier(image, lines);
    while (next < texts.length && lines[next]!.middle >= frontier) blocks.push(texts[next++]!);
    blocks.push(...(image.read() ?? []));
  }
  blocks.push(...texts.slice(next));
}

/** The height a cell paragraph occupies on the page: the middle an image is ordered against
 *  (`./cell-text.ts#CellLine`), and the extent its text really covers — its first line's top down to its last
 *  line's bottom. */
interface CellParagraphBox {
  middle: number;
  top: number;
  bottom: number;
}

/**
 * AN IMAGE THAT COVERS SEVERAL LINES IS NOT INSERTED BETWEEN THEM: IT PASSES BEFORE THE BLOCK IT OVERLAPS. Its median
 * then decides nothing.
 *
 * THE CASE: a portrait painted on the LEFT of a message that runs down its right side, over the same height, both inside
 * one cell. The photo's median falls in the MIDDLE of the message, and the image would be published between two of its
 * paragraphs, cutting the message in two.
 *
 * THE TEST IS AN OVERLAP, NOT A THRESHOLD, and it adds no constant: of the cell's paragraphs, take those whose height
 * lies inside the image's vertical extent — the ones it COVERS. If the median would put some of them before the image and
 * the others after, the image would be inserted BETWEEN two lines it covers; its frontier then becomes the image's TOP
 * EDGE and the whole covered block follows it. Cover nothing, or cover paragraphs that all fall on the same side, and
 * nothing changes: the median still decides — so a screenshot laid between two lines of instructions, covering only the
 * labels painted on it, does not move.
 *
 * ⚠️ TRIED AND REFUSED: adding a HORIZONTAL condition — "covered AND standing beside the image, without overlapping
 * it". It is false because the box we measure is the image's DRAWN box (the unit square through the CTM), not the
 * visible picture: a photo drawn wide and CLIPPED to a strip lies under the text beside it, so the rule never fires; and
 * a label standing just beside an image fires it and moves after the image. Using the visible extent would need the
 * clipping path, and would move every image box (table detection, figure labels, page furniture). Not done.
 *
 * WHAT THIS RULE DOES NOT TRY TO DO: reproduce the PDF's layout. The output is a linear sequence: side by side does not
 * exist, one of the two orders has to be chosen. This rule only stops the text being cut.
 */
function imageFrontier(image: CellImage, lines: readonly CellParagraphBox[]): number {
  const centre = (image.top + image.bottom) / 2;
  const covered = lines.filter((line) => line.bottom >= image.bottom && line.top <= image.top);
  return sharedImageFrontier(centre, image.top, covered);
}

/**
 * A MARK PAINTED k TIMES IS PUBLISHED ONCE: `extractor/glyph-positions.ts#collapseOverpaint` keeps one glyph and counts the
 * paintings. The PDF's text layer still reads the k copies — a header label painted once per column of its colspan — so
 * the k − 1 others are a removal made ON PURPOSE, recorded here for the text-conservation check.
 *
 * Exactly what is collapsed, nothing broader: only the glyphs whose `paintCount` exceeds 1, recomposed per painting count
 * with the cell's own reading, and each line recorded k − 1 times. A wider record would hide a real loss.
 */
function recordCollapsedPaintings(
  fragments: readonly GlyphFragment[],
  span: { left: number; right: number },
  bodyTextSize: number | undefined,
  recordRemoval: (text: string) => void,
): void {
  const counts = [...new Set(fragments.map((glyph) => glyph.paintCount).filter((count) => count > 1))].sort(
    (a, b) => a - b,
  );
  for (const count of counts) {
    for (const line of recomposeCellText(
      fragments.filter((glyph) => glyph.paintCount === count),
      span,
      bodyTextSize,
    )) {
      const text = line.text.trim();
      if (text.length === 0) continue;
      for (let copy = 1; copy < count; copy++) recordRemoval(text);
    }
  }
}

/**
 * A TIGHT COMB IS JOINED INTO WORDS, AND A ONE-ROW STRIP OF SINGLE CHARACTERS IS NEVER WITHHELD. Form cover sheets draw
 * one letter per box. Read cell by cell that is a row of one-letter cells no search finds, and past a caller's column cap
 * the table would be withheld whole. The row is published as ONE cell:
 *  - TIGHT COMB, whatever its column count: letters JOINED into words. The boxes are as narrow as the letters (box width
 *    over the glyph height from 1, lower bound, to `COMB_MAX_BOX_EM`), of near-equal width (`COMB_MAX_WIDTH_SPREAD`,
 *    widest over narrowest), at least `COMB_BOX_THRESHOLD` boxes filled, not all digits, no right-to-left character. An
 *    EMPTY box between two letters is a space (several, leading or trailing ones count for one, trimmed); adjacent boxes
 *    are one word — a page that draws no space after a full stop gets none.
 *  - ANY OTHER strip with more than `COMB_MIN_COLUMNS` filled boxes: characters SPACE-SEPARATED, nothing glued, nothing
 *    lost. Any other strip at or under that count stays an ordinary table (a calendar « 1 2 3 4 5 6 7 », a Y/N row or
 *    « A B C D E F » headers in wide boxes are cells).
 * Abstentions (the table stays cells): more than one row, a merged cell, an image, a link or a repainted glyph (those
 * live in cells), a box holding more than one grapheme (NFC, zero-width characters removed, `Intl.Segmenter`).
 * ⚠️ WRITTEN BIAS, ACCEPTED: a tight one-row strip of DISTINCT single letters (a weekday legend « S M T W T F S » in
 * narrow boxes) is joined into one token. Single letters carry no search value; the joined form fields do. Pinned by a
 * test. ⚠️ WRITTEN LIMITS: a right-to-left strip is never joined, and is space-separated in column (visual) order, not
 * reading order; a leading label box (« No. ») is read as one more letter of the first word.
 * Starting values to calibrate, from one population.
 */
const COMB_BOX_THRESHOLD = 6;
const COMB_MAX_WIDTH_SPREAD = 1.25;
const COMB_MAX_BOX_EM = 2.5;

const ZERO_WIDTH = /[\u200B-\u200F\u2060\uFEFF]/gu;
const RIGHT_TO_LEFT = /[\u0590-\u08FF\u202A-\u202E\u2066-\u2069\uFB1D-\uFDFF\uFE70-\uFEFE]/u;
const DIGITS = /^\p{Nd}$/u;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The box's one character; undefined when the box is empty; null when it holds more than one grapheme. */
const boxCharacter = (fragments: readonly GlyphFragment[]): string | undefined | null => {
  const text = fragments
    .map((glyph) => glyph.text)
    .join("")
    .normalize("NFC")
    .replace(ZERO_WIDTH, "")
    .replace(/\s+/gu, "");
  if (text.length === 0) return undefined;
  const parts = [...graphemes.segment(text)];
  return parts.length === 1 ? text : null;
};

/** The filled boxes of a one-row strip and the median glyph height. */
interface Strip {
  filled: { col: number; char: string }[];
  height: number;
}

/** The filled boxes of the row and the median glyph height; undefined when a box holds a link, a repainted glyph or
 *  more than one grapheme. */
function readStrip(cells: readonly (readonly GlyphFragment[])[]): Strip | undefined {
  const filled: Strip["filled"] = [];
  const heights: number[] = [];
  for (const [col, fragments] of cells.entries()) {
    if (fragments.some((glyph) => glyph.href !== undefined || glyph.paintCount > 1)) return undefined;
    const char = boxCharacter(fragments);
    if (char === null) return undefined;
    if (char === undefined) continue;
    filled.push({ col, char });
    heights.push(...fragments.filter((glyph) => glyph.text.trim().length > 0).map((glyph) => glyph.height));
  }
  return { filled, height: [...heights].sort((a, b) => a - b)[heights.length >> 1] ?? 0 };
}

/** Whether the strip is a TIGHT comb — see the comment above for each condition. */
function isTightComb({ filled, height }: Strip, widths: readonly number[]): boolean {
  if (height <= 0 || filled.length < COMB_BOX_THRESHOLD) return false;
  const { low, high } = widths.reduce(
    (extent, width) => ({ low: Math.min(extent.low, width), high: Math.max(extent.high, width) }),
    { low: Infinity, high: 0 },
  );
  const median = [...widths].sort((a, b) => a - b)[widths.length >> 1]!;
  return (
    low > 0 &&
    high <= low * COMB_MAX_WIDTH_SPREAD &&
    median >= height &&
    median <= height * COMB_MAX_BOX_EM &&
    !filled.every(({ char }) => DIGITS.test(char)) &&
    !filled.some(({ char }) => RIGHT_TO_LEFT.test(char))
  );
}

/** A strip of more filled boxes than this is a COMB — a word written one letter per cell — and its row is published as
 *  one cell of space-separated characters rather than as a table. A GEOMETRY threshold, not a cap: nothing is withheld by
 *  it, so it is not a `ReaderLimits` field and no caller moves it; moving a caller's column cap does not change what a
 *  comb is. */
const COMB_MIN_COLUMNS = 21;

/** The width of each grid column: the gaps between its column boundaries. */
const columnWidthsOf = (grid: TableGrid): number[] =>
  grid.colBoundaries.slice(1).map((boundary, index) => boundary - grid.colBoundaries[index]!);

/** The text of a one-row strip published as one cell (see `COMB_BOX_THRESHOLD`), or `undefined` when the row stays a
 *  table. */
function combText(
  cells: readonly (readonly GlyphFragment[])[],
  grid: TableGrid,
  merge: MergeMap | undefined,
  hasImages: boolean,
): string | undefined {
  if (hasImages || grid.rowBoundaries.length !== 2) return undefined;
  if (merge?.cells.some((cell) => cell.colspan > 1 || cell.rowspan > 1)) return undefined;
  const strip = readStrip(cells);
  if (strip === undefined) return undefined;
  const { filled } = strip;
  const widths = columnWidthsOf(grid);
  if (isTightComb(strip, widths))
    return filled.reduce(
      (text, { col, char }, index) => text + (index > 0 && col - filled[index - 1]!.col > 1 ? " " : "") + char,
      "",
    );
  return filled.length > COMB_MIN_COLUMNS ? filled.map(({ char }) => char).join(" ") : undefined;
}

/** Renders the table `grid` describes, from this page's own glyphs. The prose above and below the grid is the caller's.
 *  Returns the blocks the region publishes: ONE table block, or — a region of one content column — its cells' blocks,
 *  flat, in row order (`flatOneColumnRegion`).
 *  Returns `undefined` — never a partial render — the moment the content does not fit the grid cleanly: the CALLER falls
 *  back to flat text, never silently; this function never guesses at a partial table. */
export function renderTableRegion(
  grid: TableGrid,
  glyphs: readonly GlyphFragment[],
  merge: MergeMap | undefined,
  /** The page's large images whose centre is inside this grid, NOT read yet —
   *  see `placeCellImages`. Read only once the table is sure to render. */
  images: readonly CellImage[] = [],
  /** What the render REPORTS, never part of the blocks. `removal` receives each text this table publishes fewer times
   *  than the PDF paints it — see `recordCollapsedPaintings`; called only once the table is sure to render.
   *  `flattened` is called once when this region is published FLAT by the one-column rule (`flatOneColumnRegion`) — the
   *  caller lists the page in `PdfExtractResult.flattenedGridPages`, to tell a DECIDED flattening from a missed table —
   *  and never when a table block comes out (the comb included). */
  report: { removal?: ((text: string) => void) | undefined; flattened?: (() => void) | undefined } = {},
  /** Is this token written whole in the document? With the table's padding, joins a word a cell cut without a hyphen
   *  (`./cell-text.ts#isCutWord`). Absent, no such word is joined. */
  isDocumentWord?: (token: string) => boolean,
  /** How the page rules the grid's rows (`../detect/row-ruling.ts`), for the case families; absent for a grid read
   *  without rules. */
  ruling?: RowRuling,
): IRBlock[] | undefined {
  const top = grid.rowBoundaries[0]!;
  const bottom = grid.rowBoundaries[grid.rowBoundaries.length - 1]!;
  // THE PAGE'S BODY TEXT, measured once over all its cells: it sets the indent threshold at the scale of the source
  // instead of carrying a page size into it.
  const bodyTextSize = findDominantTextSize(glyphs, SIZE_STEP_PT);

  // THE TABLE CONTENT COMES FROM THE GLYPHS, NOT FROM THE RUNS. A text run may CROSS cell boundaries (one run carrying
  // the content of three cells), and would be ambiguous. At the glyph level the ambiguity disappears by construction — a
  // character crosses no boundary — and a space is a glyph of ordinary width, not a filler that spans a column.
  const inRange = gatherRotatedWords(
    glyphs.filter((glyph) => {
      const center = glyph.y + glyph.height / 2;
      return center <= top && center >= bottom;
    }),
  );
  // The grid found real borders or alignment, but no text actually sits inside them (a decorative box, an empty template
  // row) — nothing to build a table FROM.
  if (inRange.length === 0) return undefined;

  // WRITTEN LIMIT: a grid with glyphs ambiguous or outside it renders no table; its text stays published as prose.
  // Guarded as intended, not a defect of the grid reading.
  const { cells, ambiguous, outside } = assignFragmentsToCells(inRange, grid, merge);
  // TRIED AND SET ASIDE: exempting an AMBIGUOUS glyph declared an artifact from this refusal (left out of the cells, its
  // text published as a paragraph after the table). On pages whose producer declares EVERYTHING an artifact it tore words
  // apart between cells and the paragraph, and interleaved a watermark into cell words; the artifact share of the page
  // does not separate the populations. A watermark whose rotation is lost before `glyph-positions` leaves an angle rule
  // nothing to measure. Until then an ambiguous artifact glyph refuses the table.
  // A SPACE IS NOT CONTENT, past the grid or across a boundary: a word processor may end a wrapped line with a space
  // whose centre lies a few points beyond the right border, or set a space in a larger font than its line, reaching over
  // the row boundary above (11 p22, 09/12/2026). It explains nothing the table must hold and stays in its centre's cell.
  // Text outside or across still refuses.
  const isText = (glyph: GlyphFragment): boolean => glyph.text.trim().length > 0;
  if (ambiguous.some(isText) || outside.some(isText)) return undefined;
  // Not for a region of ONE content column (a frame around prose, 10 p38): read as prose it keeps its lists and its
  // spaces, read from its cells it loses both, so a crossing space still refuses it.
  if (ambiguous.length > 0 && contentColumnsOf(cells, images, grid).size < 2) return undefined;

  // THE CROSS-CHECK — two independent readings of the same merge, which must agree. The `colspan` is read from the
  // missing SEPARATORS; a producer may paint the label of a merged cell once per sub-column covered — hence a
  // `paintCount` that equals the same number. If the two contradict each other, we do not rule: we fall back on flat
  // text. A table built on two signals that contradict each other would be "plausible and wrong".
  // The check ONLY FIRES if over-painting exists (`paintCount > 1`): many producers draw a merged cell only once, and the
  // absence of the second signal is not a contradiction.
  if (merge !== undefined && !paintingsAgreeWithMerges(cells, merge)) return undefined;

  // Placed before `recordCollapsedPaintings`: a comb abstains on a repainted glyph, so it has no collapsed painting to
  // record.
  const comb = combText(cells[0] ?? [], grid, merge, images.length > 0);
  if (comb !== undefined) return [combTable(comb, grid)];

  // THE DOCUMENT'S PROPORTIONS, PASSED ON AS THEY ARE: the gaps between the grid's column boundaries. Without them the
  // columns would be distributed equally, a wide column of text getting the room of a narrow empty one. Nothing is
  // guessed: it is a copied measurement.
  const columnWidths = columnWidthsOf(grid);

  // THE HEADER HEIGHT IS READ FROM THE MERGE, it is not guessed. A first-row cell that SPANS the next row describes a
  // two-level header; the header block has the height of the largest of these merges. Without a vertical merge the value
  // is 1: the first row is the header, a sound default rather than a guess dressed up as a decision.
  const headerRows = countHeaderRows(merge);

  const imagesByCell = imagesPerCell(images, grid, merge);
  const hrefOf = linkTargetsOf(inRange);

  const contentColumns = contentColumnsOf(cells, images, grid);
  const cutWords = isDocumentWord
    ? { padding: measureCellPadding(cells, grid.colBoundaries), isDocumentWord }
    : undefined;

  // A REGION OF ONE COLUMN: THE CONDITION UNDER WHICH A CELL JOINS ITS LINES (the reasoning is at
  // `pdf-cell-paragraphs.ts`) AND UNDER WHICH THE REGION IS PUBLISHED FLAT (`flatOneColumnRegion`). Read on the columns
  // that actually CARRY something, the same set `dropEmptyColumns` publishes: a thin empty sliver beside the text column
  // is not a second column any more than a margin is.
  const contentColumnCount = columnWidths.filter((_, col) => contentColumns.has(col)).length;

  // A merged row renders FEWER cells than the grid has columns: the fragments of the covered columns are joined, and the
  // cell carries its `colspan`.
  const built = cells.map((_, rowIndex) =>
    collectRowCells(cells, rowIndex, merge).map(({ fragments: cellFragments, cell }) => {
      // A LOGICAL LINE IS NEVER MERGED WITH ITS NEIGHBOUR HERE. `recomposeCellText` tells a wrap (it joins) from a real
      // break (it separates) — without that, a subject and its teacher would read as one name, « plausible, invisible,
      // false ». What the rules below decide is only how a break that STAYS is published: a line break inside one
      // paragraph, or two paragraphs.
      //
      // `depth` is available and DELIBERATELY UNUSED: keeping the separation claims nothing; deciding that « indented »
      // means « subordinate » is a claim of another class.
      const span = { left: grid.colBoundaries[cell.col]!, right: grid.colBoundaries[cell.col + cell.colspan]! };
      const recomposed = recomposeCellText(cellFragments, span, bodyTextSize, cutWords);
      const lines = JOIN_CELL_LINES && contentColumnCount === 1 ? joinCellLines(recomposed, span.right) : recomposed;
      recordCollapsedPaintings(cellFragments, span, bodyTextSize, report.removal ?? (() => {}));
      // Its paragraphs, and its bulleted lists when it holds readable ones (`./pdf-cell-lists.ts`).
      const { blocks, boxes } = cellTextBlocks(lines, ({ text, fragments, raised }) =>
        cellInlines(text, fragments, hrefOf, raised),
      );
      // Written limit: a cell carries no bold. A `CellLine` carries no emphasis, and a cell paragraph is one plain
      // inline; the text itself is kept.
      //
      // In a cell, a line the join left alone is a line break, not a new paragraph (`cellParagraphs`): only a real
      // paragraph blank, measured by the vertical gap, opens a second paragraph.
      //
      // The join runs first, and only in a table of one column, whose cell spans the whole width so that the margin
      // the join asks against is real (`pdf-cell-paragraphs.ts`). A piece that is only a number never joins.
      // Tried then dropped, in tables of several columns:
      // 1. shape and contiguity in the PDF flow: two items opened by drawn bullets, absent from the text layer,
      //    became one sentence the document does not write;
      // 2. the ordinary paragraph rules on the logical lines of `recomposeCellText`, with the cell's widest line or
      //    the cell's right edge as the margin: a cell of two lines has no margin of its own, the shorter line never
      //    has room, and distinct entries of one cell rejoin (a subject and its teacher, two grades).
      // Written limit: a one-column table whose cell holds a list still glues two entries together.

      placeCellImages(blocks, boxes, imagesByCell.get(`${cell.row},${cell.col}`) ?? []);

      return { cell, blocks, header: rowIndex < headerRows };
    }),
  );

  // A CASE FAMILY DECIDES FIRST (`../families/index.ts`): a form keeps its blank column, the field, to the page.
  const family = familyDecision(gridFactsOf(columnWidths, contentColumns, cells, images.length, ruling));
  if (family === undefined && contentColumnCount === 1 && images.length === 0) return flatReported(built, report);
  const keep = family === "table" ? new Set(columnWidths.keys()) : contentColumns;
  const { rows, columnWidths: kept } = dropEmptyColumns(built, columnWidths, keep);
  const widths = kept === undefined ? {} : { columnWidths: kept };
  const blanks = family === "table" ? { keepsBlankColumns: true as const } : {};
  // A ONE-cell row that merely continues a URL goes back into the cell above (`pdf-row-url-join.ts`).
  return [{ kind: "table", rows: joinCutUrlRows(rows), ...widths, ...blanks }];
}

type TableBlock = Extract<IRBlock, { kind: "table" }>;

/** THE CROSS-CHECK of a merge: every glyph painted more than once in a merged cell is painted once per column it spans.
 *  True when no merged cell carries repainted glyphs: the absence of the second signal is not a contradiction. */
function paintingsAgreeWithMerges(cells: readonly (readonly GlyphFragment[][])[], merge: MergeMap): boolean {
  for (const cell of merge.cells) {
    if (cell.colspan <= 1) continue;
    const painted = (cells[cell.row] ?? [])
      .slice(cell.col, cell.col + cell.colspan)
      .flat()
      .filter((glyph) => glyph.text.trim().length > 0 && glyph.paintCount > 1);
    if (painted.length > 0 && painted.some((glyph) => glyph.paintCount !== cell.colspan)) return false;
  }
  return true;
}

/** The comb's one-cell table, as wide as the grid. */
function combTable(comb: string, grid: TableGrid): TableBlock {
  const width = grid.colBoundaries[grid.colBoundaries.length - 1]! - grid.colBoundaries[0]!;
  return {
    kind: "table",
    columnWidths: [width],
    rows: [{ cells: [{ blocks: [{ kind: "paragraph", inlines: [{ text: comb }] }] }] }],
  };
}

/** The glyphs a link is tied to (`links/pdf-links.ts#buildPageLinkTie`), by identity: the cell's lines keep the same objects. */
function linkTargetsOf(glyphs: readonly GlyphFragment[]): Map<Fragment, string> {
  const hrefOf = new Map<Fragment, string>();
  for (const glyph of glyphs) if (glyph.href !== undefined) hrefOf.set(glyph, glyph.href);
  return hrefOf;
}

/** WHERE THE CONTENT LIES, column by column of the grid — what `dropEmptyColumns` reads. A glyph marks the box it was
 *  assigned to; an image marks the column of its centre, the same centre that placed it in its cell. */
function contentColumnsOf(
  cells: readonly (readonly (readonly GlyphFragment[])[])[],
  images: readonly CellImage[],
  grid: TableGrid,
): Set<number> {
  const columnOf = (x: number): number => {
    let col = 0;
    while (col < grid.colBoundaries.length - 2 && x > grid.colBoundaries[col + 1]!) col++;
    return col;
  };
  const contentColumns = new Set<number>();
  for (const row of cells) {
    row.forEach((boxGlyphs, col) => {
      if (boxGlyphs.some((glyph) => glyph.text.trim().length > 0)) contentColumns.add(col);
    });
  }
  for (const image of images) contentColumns.add(columnOf((image.xMin + image.xMax) / 2));
  return contentColumns;
}

/** The one-column exit: the region's cells flat (`flatOneColumnRegion`), the flattening reported first. */
function flatReported(
  built: readonly (readonly { blocks: IRBlock[] }[])[],
  report: { flattened?: (() => void) | undefined },
): IRBlock[] {
  report.flattened?.();
  return [...flatOneColumnRegion(built)];
}

/**
 * A REGION OF ONE CONTENT COLUMN IS PUBLISHED AS ITS CELLS' BLOCKS, FLAT, IN ROW ORDER — NOT AS A TABLE.
 *
 * WHY. A grid of one column offers no second reading that confirms a table: nothing aligns across columns. The borders
 * say « table », the content says « a stack of paragraphs », the two readings diverge — so the table abstains and the
 * prose is published. The count is the CONTENT column count, the one `dropEmptyColumns` publishes: an empty sliver
 * beside the text column is not a second column.
 *
 * WHAT STAYS. The cells are still read glyph by glyph (`recomposeCellText`, the one-column join included): the page is
 * NOT re-read as prose, which would cut its paragraphs at every cell boundary. A row the grid cut through a box's fill
 * band stays its own paragraph(s): a written limit, not this rule's. An empty cell yields nothing.
 *
 * ABSTENTION (the table stays): a cell carrying an image the grid claims — flat, the image would have no cell to live in
 * (`placeCellImages`).
 *
 * THE COMB NEVER REACHES HERE: `combText` returns far above, and its region has one character per box, in as many
 * columns. So a one-column table block can still be published, by that path only.
 *
 * NOT CODED, WRITTEN: lists and nested tables are not read inside a PDF cell, so a cell's blocks are paragraphs and
 * nothing is lost by publishing them bare.
 *
 * TRIED AND REJECTED: keeping a one-column table when EVERY cell holds exactly one paragraph — its real discriminant is
 * « no empty cell », an accident of form.
 */
function flatOneColumnRegion(built: readonly (readonly { blocks: IRBlock[] }[])[]): IRBlock[] {
  return built.flatMap((row) => row.flatMap(({ blocks }) => blocks));
}

/**
 * A GRID COLUMN WITH NOTHING IN IT, IN ANY ROW, IS NOT PUBLISHED. Nothing means no text and no image located in that
 * column (`contentColumns`). A merged cell that crosses the column keeps it only if part of its content lies IN it;
 * otherwise the cell just loses one unit of `colspan`. Nothing can be lost by construction: every piece of content marks
 * the column it lies in, so a cell whose columns are all dropped is empty.
 *
 * WHY THE GEOMETRY AND NOT THE CELLS. A cell that merely crosses an empty column says nothing about that column: when
 * every row is one cell spanning a thin sliver and the text column, read on the cells alone, where a merged cell's
 * content has no position, the sliver stays; read on the geometry it goes.
 *
 * WHY HERE. This is the last place where content still has a position; the document model's table only knows cells.
 * What it drops are gaps between boxes, margins and slivers left by borders that do not align, and layout columns.
 *
 * A HEADING IS CONTENT: an entirely empty column has no heading either, so a column headed and empty below is kept.
 *
 * ABSTENTIONS, the table staying as it was: no content column at all, a row
 * that would lose all its cells (an empty `<tr>`), and a cell that would vanish
 * while holding a block (the construction above says it cannot; it is checked).
 *
 * WRITTEN LIMIT: this runs page by page, so a column empty on one page and
 * filled on the next gives two tables of different widths. Tables are never
 * joined across pages, so this costs nothing.
 */
function dropEmptyColumns(
  built: readonly (readonly { cell: MergedCell; blocks: IRBlock[]; header: boolean }[])[],
  columnWidths: readonly number[],
  contentColumns: ReadonlySet<number>,
): Pick<TableBlock, "rows" | "columnWidths"> {
  const kept = columnWidths.map((_, col) => contentColumns.has(col));
  const spanOf = (cell: MergedCell): number => kept.slice(cell.col, cell.col + cell.colspan).filter(Boolean).length;
  const abstain =
    !kept.some(Boolean) ||
    built.some((row) => row.length > 0 && row.every(({ cell }) => spanOf(cell) === 0)) ||
    built.some((row) => row.some(({ cell, blocks }) => spanOf(cell) === 0 && blocks.length > 0));
  const span = abstain ? (cell: MergedCell): number => cell.colspan : spanOf;
  return {
    columnWidths: abstain ? [...columnWidths] : columnWidths.filter((_, col) => kept[col]),
    rows: built.map((row) => ({
      cells: row
        .filter(({ cell }) => span(cell) > 0)
        .map(({ cell, blocks, header }) => ({
          blocks,
          ...(span(cell) > 1 ? { colspan: span(cell) } : {}),
          ...(cell.rowspan > 1 ? { rowspan: cell.rowspan } : {}),
          ...(header ? { header: true as const } : {}),
        })),
    })),
  };
}
