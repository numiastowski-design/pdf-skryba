/** The lists a PDF never declares, found in the markers and the hanging indent of its lines.
 *  Not here: how a list becomes document blocks, nor paragraph grouping, both in `paragraphs/pdf-paragraphs.ts`. */
import { computeMaximum } from "../util";
import { SAME_LINE_PT } from "./rules";

/**
 * The lists of a PDF, without a model.
 *
 * The rule: an item is a line indented against the body; a list is a run of at least two items, at least half of
 * which carry a readable marker.
 * A marker alone is not enough: a dash opening a sentence, a reference number or a date carry one. The indent alone
 * is not enough either: it finds far too many runs.
 * Chosen bias: the rule under-detects. A missed list loses no text; an invented list lies about the structure.
 * Not kept: the nesting level, drawn from successive quantised indents.
 *
 * BULLETS: A LIST ONLY IN THE SIMPLE CASE. A bullet is what this reader reads worst (a symbol-font letter, a dash glued
 * to its word, a vector disc, a wrapped line taken for an item), and the list is what lets the marker be REMOVED, so a
 * misread marker would make a false list. `findListRuns` therefore publishes no run of bullets or dashes: such a run stays
 * paragraphs, the marker kept in the text (nothing removed, nothing lost). Only `findBulletRuns` publishes a bulleted list,
 * under its own conditions. Measured on 51 French and English PDFs: 84 lists, 318 items, 0 invented list.
 */

/**
 * The markers. The bullet character is often absent from the text layer (drawn beside it), so the pattern never
 * decides alone: the indent carries the signal and the marker confirms.
 *
 * And when the character IS there, it can be wrong (see the written limits below): a symbol font writes its bullet as
 * « x » or as a private code point, and only the font would tell. The font is not read here; the glyph reader
 * translates the Symbol and Wingdings fonts before (`extractor/pdf-symbol-verdict.ts`, 12/12/2026).
 */
/** The bullet characters the list reader knows, once. « → » since 10/12/2026: Word's arrow bullet, glossary 04 p28
 *  (an opening of the simple run too since 15/12/2026, `BULLET_LEAD_CHARS`).
 *  « ◼ » since 12/12/2026: Word's square bullet painted in Wingdings, now read as what it draws (47-GrandSoissons p4). */
const BULLET_CHARS = "•▪◦‣·●⁃→◼";
/** A line opening on a bullet. Its behaviour, with the four other marker patterns below, is frozen as a matrix in
 *  `./list.markers.test.ts`: one line per example, one column per rule, so a drift shows as a cell. */
export const BULLET = new RegExp(`^\\s*[${BULLET_CHARS}]\\s*`, "u");
/**
 * THE BLANK AFTER THE DASH IS REQUIRED, AND THAT IS A DECISION. Word 2007 glues its dash to its word (« -Ensures
 * Safety of the patient »), so such items publish as paragraphs.
 *
 * Accepting a glued dash was built and measured, then dropped. Over 39 French and English PDFs, 22 lines open on a
 * dash with NO blank after it, in 3 documents:
 *   · 7 REAL items, where the dash IS the bullet (read on the page image);
 *   · 15 that are not, and the two conditions already hold every one of them out of any list on their own: two
 *     wrapped lines continuing « ALK–positive » (not indented), « -30- » (the end mark of a press release, not
 *     indented), and a timeline (« -Jan 2014--CAAS approves… », 11 lines, never two indented in a row).
 * So the rule produced no false list at all, and it was still dropped. The text of the 7 items already comes out one
 * item per line: the list was a comfort, and its only effect on the text was to REMOVE the leading dash from 7 items.
 * A character of the document less, for nothing findable more. To reopen the day a document really loses something
 * here.
 */
export const DASH = /^\s*[-–—]\s+/u;
export const NUMBERED = /^\s*(\d{1,2})[.)]\s+/u;
export const LETTERED = /^\s*[a-zA-Z][.)]\s+/u;
export const ROMAN = /^\s*[IVXivx]{1,4}[.)]\s+/u;

/** The indent is quantised: two lines at 53.8 and 54.1 are at the same level. */
const INDENT_QUANTUM_PT = 3;
/** A lone item is not a list: it is an indented paragraph. */
const MIN_ITEMS = 2;

/*
 * WRITTEN LIMIT, NOT A DEFECT TO FIX. A labelling re-read of French and English documents found 35 items published as
 * plain paragraphs, in 8 documents, in three shapes: marked items that are NOT indented (20), several items fused into
 * one block (8), and word markers such as « Pas 1 : » (7). No text is lost; it stays searchable.
 * Tried and set aside: a run of CONSECUTIVE numbers (n, n+1…) standing in for the indent. Measured over 34 French and
 * English PDFs: 7 runs, 17 items, no false list, and roughly half of the 20 unindented items, since any block slipped
 * between two items breaks the run. Too much mechanism for that gain. To reopen only if a real document loses
 * something because of a missed list.
 *
 * THREE MORE FAMILIES OF BULLET, MEASURED AND LEFT ALONE (the text already comes out line by line in all three, so the
 * drawn bullet is a comfort, and a marker that is not read is a marker that cannot be removed by mistake). The glued
 * dash is a fourth, written at `DASH` above.
 *
 * 1. **A BULLET PAINTED IN A SYMBOL FONT.** The same glyph comes out three different ways, because a symbol font's
 *    glyphs have no character identity and the Unicode value a reader gives them is an accident of the font's cmap (a
 *    symbolic TrueType (3,0) cmap maps to 0xF000 + code; ISO 32000-1 §9.6.6.4):
 *      SymbolMT 0xB7   → « • » U+2022,  68 runs, 6 documents: read
 *      Wingdings 0xFC  → U+F0FC,        17 runs, 1 document: a private code point, published as a tofu box
 *      SymbolMT 0x78   → « x » U+0078,  24 runs, 1 document: a LETTER
 *    The character cannot be the test, so the FONT would have to be: over 39 French and English PDFs, every run painted
 *    in a font named for a symbol family is 116 runs, 9 fonts, 8 documents, ALL of ONE character and ALL bullets: 0 run
 *    of prose, 0 run longer than one character. The discriminant is clean; its price is not. It needs the font name
 *    resolved, a new field on every text run, and a new field on every line. Built and measured that way, it gave ONE
 *    list of 6 items whose 6 lines already come out one per line. To reopen only if a document loses text for it.
 *    Also tried: the private-use range U+E000–U+F8FF as the test, which PyMuPDF4LLM does with U+F0B7 and U+F0A7
 *    hard-coded. No new reading, 17 lines on the corpus, all bullets, 0 false; but it catches only the Wingdings
 *    shape, not the « x », and it publishes a list in place of lines that are already right.
 *    REOPENED 12/12/2026 for Wingdings, when a document INVENTED text for it: 47-GrandSoissons writes ■ and ● in a font
 *    named « Wing » as the codes of « n » and « l », nine letters on the page. The glyph reader now translates every
 *    Wingdings code by the N4384 table (`doc-ir` `wingdingsFontText`) and ◼ joined the bullets. SymbolMT « x » stays.
 *
 * 2. **A DISC DRAWN IN VECTOR, not written.** One document marks 37 lines with a filled circle of 3.7 to 3.8 pt; all 37
 *    sit 8.2 to 8.4 pt to the left of their line, on its baseline band (dy 2.1 to 2.6 pt): geometry clean enough to
 *    attach. What stops it is elsewhere and it is bigger: every page of that document publishes as ONE TABLE, and a
 *    table cell's blocks are built without the paragraph grouping, so no list is ever looked for inside a cell. The
 *    marker would change nothing. And the size is no discriminant on its own: another document draws a watch with 484
 *    small paths of 26 different sizes, 1.2 to 6.3 pt, 15 of which sit just left of a line.
 * 3. **A WRAPPED LINE TAKEN FOR AN ITEM.** A date published as an item of its own: it is the end of the line above,
 *    indented like the items around it and carrying no marker, which the « half of them marked » rule lets in. Counted
 *    over every item the 39 French and English PDFs publish (78), it is the ONLY one. One case is not a family, and no
 *    text is lost.
 */

export const quantiseIndent = (x: number): number => Math.round(x / INDENT_QUANTUM_PT) * INDENT_QUANTUM_PT;

/**
 * `letter` is a letter or a Roman numeral: « a. », « iv) ». It counts as a marker for the list rule, but it never
 * leaves the text. A document list has no marker type, so the only ordered rendering counts 1, 2, 3: stripping « a. »
 * would replace every letter with a number, and the letters would be lost. A run of letters is therefore a BULLET list
 * whose items keep « a. » in their text: the simplest form that loses nothing and still says "these are items". Set
 * aside: no list at all (the items would then read as loose paragraphs), and a marker type in the document model (a
 * change to every renderer for one document).
 */
type MarkerKind = "bullet" | "ordered" | "letter";

export interface Marker {
  kind: MarkerKind;
  /** What the marker occupies at the head of the text, removed from the rendering only when the list's own marker
   *  replaces it. */
  length: number;
  /** The number read, on an ordered marker that carries one. */
  value?: number;
}

/**
 * The marker at the head of a line, if any. A marker is read, not interpreted: "ordered" is what a number says, not
 * an inference on intent.
 *
 * It reads the text and nothing else: a marker the text cannot name is a written limit here, not a parameter (see
 * above).
 */
export function readMarker(text: string): Marker | undefined {
  const numbered = NUMBERED.exec(text);
  if (numbered !== null) return { kind: "ordered", length: numbered[0].length, value: Number(numbered[1]) };
  for (const [pattern, kind] of [
    [BULLET, "bullet"],
    [DASH, "bullet"],
    [ROMAN, "letter"],
    [LETTERED, "letter"],
  ] as const) {
    const match = pattern.exec(text);
    if (match !== null) return { kind, length: match[0].length };
  }
  return undefined;
}

export interface ListCandidate {
  /** Indented against the document's body: the necessary condition. */
  isIndented: boolean;
  marker: Marker | undefined;
  /** The block's left edge, its marker INCLUDED: the lowest left of its lines. */
  left?: number;
  /** Where a numbered block's text starts (`findItemTextLeft`). Absent: no reading,
   *  or two readings that disagree. */
  textLeft?: number;
  /** Present on a paragraph block: where it sits on the page (`readBlockLayout`). */
  geometry?: BlockGeometry;
  /** Present when the block opens on a real bullet character of its own (`readBlockLayout`). */
  bullet?: BulletLead;
}

interface ListRun {
  /** Inclusive. */
  start: number;
  /** Inclusive. */
  end: number;
  isOrdered: boolean;
}

/**
 * The runs of items in a sequence of consecutive blocks.
 *
 * A block joins the current run when it is indented; the run closes at the first block that is not. It is kept only
 * with at least `MIN_ITEMS` blocks, at least half of them marked. `ordered` follows the majority of the markers read.
 *
 * Tried and set aside: requiring the run's MARKED blocks to share one quantised indent (the literature's « bullet
 * partner detection AT THE SAME LEVEL », of which only the partner is kept). It was written to hold back the one false
 * list the symbol-font marker produced (eight booklet pages imposed on one sheet, columns not cut, markers at 138,
 * 144, 312 and 318 pt). With the markers actually read, the level changes NOTHING over 39 French and English PDFs. A
 * guard that guards nothing is mechanism, so it is not here: to reopen with the page that needs it.
 */
export function findListRuns(candidates: readonly ListCandidate[]): ListRun[] {
  const runs: ListRun[] = [];
  let start: number | undefined;

  const closeRun = (end: number): void => {
    if (start === undefined) return;
    const runCandidates = candidates.slice(start, end + 1);
    const marked = runCandidates.filter((candidate) => candidate.marker !== undefined);
    const countOfKind = (kind: MarkerKind): number =>
      marked.filter((candidate) => candidate.marker?.kind === kind).length;
    // A run of bullets or dashes is no list here (see the header; the simple bulleted case goes through `findBulletRuns`).
    // The majority decides, as for `ordered`, and a tie falls on the side of ABSTENTION.
    const isBulleted = countOfKind("bullet") * 2 >= marked.length;
    if (runCandidates.length >= MIN_ITEMS && marked.length * 2 >= runCandidates.length && !isBulleted) {
      const ordered = countOfKind("ordered") * 2 > marked.length;
      runs.push({ start, end, isOrdered: ordered });
    }
    start = undefined;
  };

  for (const [index, candidate] of candidates.entries()) {
    if (candidate.isIndented) {
      start ??= index;
      continue;
    }
    closeRun(index - 1);
  }
  closeRun(candidates.length - 1);
  return runs;
}

/**
 * THE SIMPLE BULLETED RUN. A run of consecutive paragraph blocks is a bulleted list when ALL of these hold:
 *   - at least `MIN_ITEMS` items, each opening on a real bullet character
 *     (• ▪ ◦ ‣ ● ◼ →) that is a run of its own: not a dash, not a symbol-font letter
 *     (« x »), not glued to its text (`readBlockLayout`);
 *   - OR, every item of the run, on a lone number « 1. » / « 1) » that is a run of its own (`ORDERED_LEAD`), the
 *     numbers following exactly (first, first+1…): an ORDERED simple run, which the ordered path publishes with the
 *     document's own numbers (`collectOrderedPieces`). Born 15/12/2026 on 01-use-of-force p40: « 1. » and « 2. » at
 *     the body's left edge, their text one tab further, the second item wrapped under its text. Not indented, so
 *     `findListRuns` never saw them. A run mixing bullets and numbers is none;
 *   - the markers are at one x, the item texts at one x right of the marker, and
 *     every wrapped line of an item is at the item-text x, never back at the
 *     marker x (each within `BULLET_RUN_MAX_DRIFT_PT`);
 *   - GUARD 1: no item carries a second bullet character (bullets laid out in two
 *     columns: « ▪ Safe Operations ▪ Delivery of high-quality… »);
 *   - indentation is NOT required.
 * Anything else stays paragraphs, marker kept in the text.
 *
 * GUARD 2, THE TAIL: an unmarked block at exactly the item-text x directly under the last item, no further below than
 * the list's own line spacing, is that item's continuation (a last item cut in two blocks) and is returned as `tail`.
 * The list's line spacing is the largest line pitch inside its own wrapped items; with none to measure it from, the
 * whole list is REJECTED (bias: abstain). Beyond that spacing the block is a paragraph of its own and the list stays.
 *
 * BULLET_RUN_MAX_DRIFT_PT = 1 pt, starting value to calibrate (the coordinate noise of `SAME_LINE_PT`). Measured over
 * 51 French and English PDFs: 84 runs (318 items) kept, every marker, text and wrapped line within 1 pt; the 14 runs
 * rejected fail on wrapped lines that are not at the text x (12), on item texts at 86.2 against 89.5 pt (1) and on a
 * bullet glued to its text (1); two of them also hold a bullet line inside an item.
 */
const BULLET_RUN_MAX_DRIFT_PT = SAME_LINE_PT;
/** How much farther than the list's own line pitch a tail may start, in points: the same noise. Starting value to calibrate. */
const BULLET_TAIL_MAX_GAP_SLACK_PT = 1;

/** « → » since 15/12/2026 (04-nserc p15: seven arrow items published as paragraphs opening on « → »). */
const BULLET_LEAD_CHARS: ReadonlySet<string> = new Set(["•", "▪", "◦", "‣", "●", "◼", "→"]);
const ANY_BULLET_LEAD = /[•▪◦‣●◼→]/u;
/** A lone number with its separator, as a run of its own: the marker of an ordered simple run. */
const ORDERED_LEAD = /^(\d{1,2})[.)]$/u;

/** A text that is one simple-run marker and nothing else: a bullet of `BULLET_LEAD_CHARS` or a lone number. */
export const isSimpleRunMarker = (text: string): boolean => BULLET_LEAD_CHARS.has(text) || ORDERED_LEAD.test(text);

/** The pieces of a line `readBlockLayout` needs: its text, left edge, baseline (decreasing down the page) and its first two items. */
export interface BlockLine {
  text: string;
  left: number;
  y: number;
  lead?: { text: string; nextLeft: number };
}

export interface BlockGeometry {
  firstLeft: number;
  /** Baseline of the first line, and of the last. */
  firstY: number;
  lastY: number;
  /** The largest distance between two consecutive lines of the block; absent for a one-line block. */
  pitch?: number;
}

export interface BulletLead {
  markerLeft: number;
  textLeft: number;
  /** The left edge of every line after the first. */
  continuationLefts: number[];
  /** Another bullet character after the first one, anywhere in the block. */
  hasSecondBullet: boolean;
  /** The number of a lone-number marker (`ORDERED_LEAD`); absent on a bullet. */
  value?: number;
}

/** What the simple-bullet rule reads of a block's lines: where the block sits, and its bullet if it opens on a real one of
 *  its own. A CONTENTS ENTRY (a line `isContentsLine`: it ends in leader dots and a page number, as the paragraph reader
 *  reads it) opens no run: « 1. Purpose … 6 » is an entry of a table of contents, not an item (15/12/2026, 08-tbs p2,
 *  11-pmogo p2, 18-rapport p2, 55-PA p2: their numbered contents came out as ordered lists). */
export function readBlockLayout(
  lines: readonly BlockLine[],
  isContentsLine: (text: string) => boolean = () => false,
): { geometry?: BlockGeometry; bullet?: BulletLead } {
  const firstLine = lines[0];
  if (firstLine === undefined) return {};
  const lastLine = lines[lines.length - 1]!;
  const pitches = lines.slice(1).map((line, index) => lines[index]!.y - line.y);
  const geometry: BlockGeometry = {
    firstLeft: firstLine.left,
    firstY: firstLine.y,
    lastY: lastLine.y,
    ...(pitches.length > 0 ? { pitch: computeMaximum(pitches, (pitch) => pitch) } : {}),
  };
  const leadText = firstLine.lead?.text.trim();
  const number = leadText === undefined ? null : ORDERED_LEAD.exec(leadText);
  if (
    lines.some((line) => isContentsLine(line.text)) ||
    firstLine.lead === undefined ||
    leadText === undefined ||
    (!BULLET_LEAD_CHARS.has(leadText) && number === null) ||
    !firstLine.text.trimStart().startsWith(leadText)
  )
    return { geometry };
  const textAfterLead = lines
    .map((line) => line.text)
    .join(" ")
    .trimStart()
    .slice(leadText.length);
  return {
    geometry,
    bullet: {
      markerLeft: firstLine.left,
      textLeft: firstLine.lead.nextLeft,
      continuationLefts: lines.slice(1).map((line) => line.left),
      hasSecondBullet: ANY_BULLET_LEAD.test(textAfterLead),
      ...(number === null ? {} : { value: Number(number[1]) }),
    },
  };
}

export interface BulletRun {
  /** First and last item, inclusive. */
  start: number;
  end: number;
  /** The index of the unmarked block that goes on with the last item, when there is one. */
  tail?: number;
  /** Every item opens on a lone number, and the numbers follow. */
  isOrdered: boolean;
}

const isNear = (a: number, b: number): boolean => Math.abs(a - b) <= BULLET_RUN_MAX_DRIFT_PT;

/** The simple bulleted runs among consecutive blocks: see the rule above. */
export function findBulletRuns(candidates: readonly ListCandidate[]): BulletRun[] {
  const runs: BulletRun[] = [];
  let index = 0;
  while (index < candidates.length) {
    if (candidates[index]!.bullet === undefined) {
      index++;
      continue;
    }
    // A run holds one kind of marker: a lone number next to bullets is the end of one run and the start of another.
    const isNumbered = candidates[index]!.bullet!.value !== undefined;
    let end = index;
    while (
      candidates[end + 1]?.bullet !== undefined &&
      (candidates[end + 1]!.bullet!.value !== undefined) === isNumbered
    )
      end++;
    const run = checkBulletRun(candidates, index, end);
    if (run !== undefined) runs.push(run);
    index = end + 1;
  }
  return runs;
}

/** The largest value of a list, or `undefined` for an empty one. */
const largestOf = (values: readonly number[]): number | undefined =>
  values.length > 0 ? computeMaximum(values, (value) => value) : undefined;

/** Are the items' markers at one x, their texts at one x right of the marker, every wrapped line at the text's x, and
 *  no second bullet inside an item? */
const isSimpleBulletRun = (items: readonly BulletLead[], markerLeft: number, textLeft: number): boolean =>
  textLeft - markerLeft > BULLET_RUN_MAX_DRIFT_PT &&
  isOneKindOfMarker(items) &&
  items.every(
    (item) =>
      isNear(item.markerLeft, markerLeft) &&
      isNear(item.textLeft, textLeft) &&
      !item.hasSecondBullet &&
      item.continuationLefts.every((left) => isNear(left, textLeft)),
  );

/** All bullets, or all numbers following exactly from the first. */
const isOneKindOfMarker = (items: readonly BulletLead[]): boolean => {
  const first = items[0]?.value;
  return first === undefined
    ? items.every((item) => item.value === undefined)
    : items.every((item, index) => item.value === first + index);
};

/** The bulleted run from `start` to `end` with its tail, or `undefined` when the run is not simple. */
const checkBulletRun = (candidates: readonly ListCandidate[], start: number, end: number): BulletRun | undefined => {
  if (end - start + 1 < MIN_ITEMS) return undefined;
  const items = candidates.slice(start, end + 1).map((candidate) => candidate.bullet!);
  const { markerLeft, textLeft } = items[0]!;
  if (!isSimpleBulletRun(items, markerLeft, textLeft)) return undefined;
  const isOrdered = items[0]!.value !== undefined;

  const nextCandidate = candidates[end + 1];
  if (
    nextCandidate?.geometry === undefined ||
    nextCandidate.marker !== undefined ||
    nextCandidate.bullet !== undefined ||
    !isNear(nextCandidate.geometry.firstLeft, textLeft)
  )
    return { start, end, isOrdered };
  const pitches = candidates.slice(start, end + 1).flatMap((candidate) => candidate.geometry?.pitch ?? []);
  // ITEMS WITHOUT A WRAPPED LINE STILL HAVE A LINE SPACING: the pitch between two consecutive one-line items
  // (five one-line questions followed by a block at the text's x must stay a list).
  const itemPitches = candidates.slice(start, end).flatMap((candidate, index) => {
    const below = candidates[start + index + 1]!.geometry;
    const itemGeometry = candidate.geometry;
    return itemGeometry === undefined || below === undefined
      ? []
      : [itemGeometry.lastY - below.firstY].filter((distance) => distance > 0);
  });
  const spacing = largestOf(pitches) ?? largestOf(itemPitches);
  if (spacing === undefined) return undefined;
  const gap = candidates[end]!.geometry!.lastY - nextCandidate.geometry.firstY;
  // The tail lies BELOW the last item: a block read after a jump up the page (another column) is never one.
  return gap > 0 && gap <= spacing + BULLET_TAIL_MAX_GAP_SLACK_PT
    ? { start, end, tail: end + 1, isOrdered }
    : { start, end, isOrdered };
};

/**
 * HOW FAR A BLOCK MAY SIT FROM AN ITEM'S TEXT AND STILL BE ALIGNED ON IT. Starting value to calibrate: 1 pt, the
 * coordinate-noise tolerance. Measured on French and English PDFs:
 *   - aligned: an item's text start read twice (after its marker, on its second line) agrees to 0.05 pt on 53 of 64
 *     items; the one unnumbered block that belongs to an item (the last line of an item split off) is 0.0 pt from its
 *     item's text;
 *   - not aligned: the nearest disagreement is 1.3 pt, on a form, and the nearest block after an item that does not
 *     continue it is 6.7 pt away.
 * Gap between the two populations: 0.05 to 1.3 pt.
 */
const ITEM_ALIGN_TOLERANCE_PT = SAME_LINE_PT;

/**
 * WHERE AN ITEM'S TEXT STARTS, from two independent readings: where the text resumes after the marker on the first
 * line, and the left of the second line (a hanging indent). Both present, they must agree, or this abstains; one
 * present, it stands alone. Abstaining means no block can continue the item.
 */
export function findItemTextLeft(readings: {
  afterMarker?: number | undefined;
  secondLine?: number | undefined;
}): number | undefined {
  const { afterMarker, secondLine } = readings;
  if (afterMarker !== undefined && secondLine !== undefined)
    return Math.abs(afterMarker - secondLine) <= ITEM_ALIGN_TOLERANCE_PT ? afterMarker : undefined;
  return afterMarker ?? secondLine;
}

/** What an ordered run becomes: blocks left as paragraphs, and lists whose items
 *  are block indices, a numbered block first. */
export type OrderedPiece = { kind: "paragraph"; index: number } | { kind: "list"; first: number; items: number[][] };

/**
 * AN ORDERED RUN PUBLISHES THE DOCUMENT'S OWN NUMBERS.
 *
 * An ordered list counts its items, so an unnumbered block let in as an item shifts every number after it (« 1. » to
 * « 5. » published as 3 to 7). The left edge of a block includes its marker, and an unnumbered block (a letter or a
 * bullet has no number) is never an item of its own:
 *   - aligned on the TEXT of the item before it (the number further left), it is that item's next paragraph;
 *   - otherwise it closes the list; before the first number it stays a paragraph.
 * GUARD: a list is kept only when its numbers follow exactly (first, first+1…, no gap, no duplicate) over at least
 * `MIN_ITEMS` items. Otherwise every block stays a paragraph, its written number in its text. The PDF libraries
 * studied keep the written number; none checks the sequence.
 *
 * Set aside: letting in a NON-indented block aligned on the item's text. It would put a « b) » and a « c) » back into
 * their item, but the same geometry is a body paragraph after a list whose markers hang in the margin (three body
 * paragraphs 0.0 pt from the text of the bullet before them). Nothing tells the two apart, so only blocks already in
 * the run are candidates.
 */
export function collectOrderedPieces(candidates: readonly ListCandidate[], start: number, end: number): OrderedPiece[] {
  const pieces: OrderedPiece[] = [];
  let items: number[][] = [];
  let numbers: number[] = [];
  let openingItem: ListCandidate | undefined;

  const closeList = (): void => {
    const isExactSequence = numbers.every((number, index) => number === numbers[0]! + index);
    if (items.length >= MIN_ITEMS && isExactSequence) pieces.push({ kind: "list", first: numbers[0]!, items });
    else for (const index of items.flat()) pieces.push({ kind: "paragraph", index });
    items = [];
    numbers = [];
    openingItem = undefined;
  };

  for (let index = start; index <= end; index++) {
    const candidate = candidates[index]!;
    const value = candidate.marker?.kind === "ordered" ? candidate.marker.value : undefined;
    if (value !== undefined) {
      items.push([index]);
      numbers.push(value);
      openingItem = candidate;
    } else if (openingItem !== undefined && continuesItem(openingItem, candidate)) {
      items[items.length - 1]!.push(index);
    } else {
      closeList();
      pieces.push({ kind: "paragraph", index });
    }
  }
  closeList();
  return pieces;
}

/** Whether `block` is the next paragraph of `item`: aligned on the item's text, which starts right of its marker. */
const continuesItem = (item: ListCandidate, block: ListCandidate): boolean =>
  item.left !== undefined &&
  item.textLeft !== undefined &&
  block.left !== undefined &&
  item.textLeft - item.left > ITEM_ALIGN_TOLERANCE_PT &&
  Math.abs(block.left - item.textLeft) <= ITEM_ALIGN_TOLERANCE_PT;
