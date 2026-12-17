/** The lists a PDF never declares, found in the markers and the hanging indent of its lines.
 *  Not here: how a list becomes document blocks, nor paragraph grouping, both in `paragraphs/pdf-paragraphs.ts`. */
import type { BlockGeometry, BulletLead } from "./bullet-runs";
import type { TypedLead } from "./typed-marker-run";
import { SAME_LINE_PT } from "./rules";

/**
 * The lists of a PDF, without a model.
 *
 * The rule: an item is a line indented against the body; a list is a run of at least two items, at least half of
 * which carry a readable marker.
 * A marker alone is not enough: a dash opening a sentence, a reference number or a date carry one. The indent alone
 * is not enough either: it finds far too many runs.
 * Chosen bias: the rule under-detects. A missed list loses no text; an invented list lies about the structure.
 * Not kept here: the nesting level, drawn from successive quantised indents (the simple bulleted run nests by its
 * markers' x since 16/12/2026, `./bullet-runs.ts`).
 *
 * BULLETS: A LIST ONLY IN THE SIMPLE CASE. A bullet is what this reader reads worst (a symbol-font letter, a dash glued
 * to its word, a vector disc, a wrapped line taken for an item), and the list is what lets the marker be REMOVED, so a
 * misread marker would make a false list. `findListRuns` therefore publishes no run of bullets or dashes: such a run stays
 * paragraphs, the marker kept in the text (nothing removed, nothing lost). Only `./bullet-runs.ts#findBulletRuns` publishes a bulleted list,
 * under its own conditions, and `./typed-marker-run.ts` when the marker is typed in its run (17/12/2026). Measured on 51 French and English PDFs: 84 lists, 318 items, 0 invented list.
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
 *  (an opening of the simple run too since 15/12/2026, `./bullet-runs.ts#BULLET_LEAD_CHARS`).
 *  « ◼ » since 12/12/2026: Word's square bullet painted in Wingdings, now read as what it draws (47-GrandSoissons p4).
 *  « ➢ » since 16/12/2026: Word's arrow-head bullet (11-pmogo-cra p19-p30). « ⮚ » since 17/12/2026: Wingdings' arrow-head
 *  as the N4384 table reads it (49-GrandSoissons-RPQS p12). */
const BULLET_CHARS = "•▪◦‣·●⁃→◼➢⮚";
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

/*
 * WRITTEN LIMITS OF THE REVIEW OF 17/12/2026 (no text lost in any; each a decision for the owner, not a threshold).
 *  - A CHECKLIST BOX is no bullet: sample_2666 p1 sets « □ » (U+25A1) as a run of its own at 42.0 pt, its text at 60.0
 *    pt, six lines. Published as a bullet list, the box would become a bullet (a mark changed); Confluence's own
 *    checklist is a construct the app does not use. Kept as paragraphs opening on « □ ».
 *  - A CHECKBOX THAT IS NO CHARACTER: sample_2653 and sample_5233 paint each checklist line's box as code 0 of a subset
 *    font, which the font's own /ToUnicode maps to U+0000, refused as no character (`extractor/pdf-fonts/to-unicode.ts`);
 *    what is painted is the font's .notdef glyph. The PDF names no box: the line's words are kept, no list is drawn from
 *    a glyph without identity.
 *  - LETTERS AND ROMAN NUMERALS stay in the text of a bullet list (`MarkerKind`): « • i. Tender process… » (10-lpc p7).
 *    The review reads the bullet as one mark too many; the other two forms lose something (an ordered list renumbers
 *    i. as 1., paragraphs lose the list).
 *  - A LIST GOING ON FROM THE PAGE BEFORE starts at depth 0: 08-ontario p6 opens on « o » items whose « • » item is on
 *    p5. Nesting them would need an empty item; the contents family decided the same (`paragraphs/contents-depth.ts`,
 *    owner 16/12/2026).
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
  /** Present when the block opens on a marker typed in its first run (`./typed-marker-run.ts#readTypedLead`). */
  typed?: TypedLead;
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
    // A run of bullets or dashes is no list here (see the header; the simple bulleted case goes through `./bullet-runs.ts`).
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

/** A lone numbered item, held until the list after it says whether it opens a list of its own (`echoesNextList`). */
type HeldPiece = OrderedPiece | { kind: "lone"; first: number; items: number[][] };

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
  const pieces: HeldPiece[] = [];
  let items: number[][] = [];
  let numbers: number[] = [];
  let openingItem: ListCandidate | undefined;

  const closeList = (): void => {
    const isExactSequence = numbers.every((number, index) => number === numbers[0]! + index);
    if (items.length >= MIN_ITEMS && isExactSequence) pieces.push({ kind: "list", first: numbers[0]!, items });
    else if (items.length === 1) pieces.push({ kind: "lone", first: numbers[0]!, items });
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
  // From the last piece up, so that a lone number before a lone number that became a list follows it (08-tbs p9: « 1. »,
  // letters, « 2. », letters, then 3 to 5).
  for (let k = pieces.length - 1; k >= 0; k--) {
    const piece = pieces[k]!;
    if (piece.kind === "lone" && echoesNextList(candidates, piece, pieces.slice(k + 1)))
      pieces[k] = { kind: "list", first: piece.first, items: piece.items };
  }
  return pieces.flatMap((piece): OrderedPiece[] =>
    piece.kind === "lone" ? piece.items.flat().map((index) => ({ kind: "paragraph", index })) : [piece],
  );
}

/**
 * FAMILY « LONE NUMBER BEFORE ITS LIST » (17/12/2026). A list cut by the page and by a sub-heading leaves one numbered
 * item alone: 38-SOP-Video-Appraisals p6 opens on « 7. The appraiser should… » (5 and 6 on p5), then « After the
 * meeting », then 8 to 11. One number counts nothing, so « 7. » stayed a paragraph keeping its number as text.
 * CONDITION, two readings that must agree: the NUMBERS (the next list of the run starts at the lone number + 1) and the
 * GEOMETRY (the lone item hangs its text right of its number, and its number x and text x are the first item's of that
 * list, `ITEM_ALIGN_TOLERANCE_PT`).
 * DECISION: the lone item is an ordered list of one item, starting at its own number. The sub-heading between stays
 * outside: one list from 7 to 11 would swallow it.
 */
const echoesNextList = (
  candidates: readonly ListCandidate[],
  lone: { first: number; items: number[][] },
  after: readonly HeldPiece[],
): boolean => {
  const next = after.find((piece) => piece.kind === "list");
  if (next?.kind !== "list" || next.first !== lone.first + 1) return false;
  const [one, two] = [candidates[lone.items[0]![0]!]!, candidates[next.items[0]![0]!]!];
  const isAligned = (a: number | undefined, b: number | undefined): boolean =>
    a !== undefined && b !== undefined && Math.abs(a - b) <= ITEM_ALIGN_TOLERANCE_PT;
  const hangs =
    one.left !== undefined && one.textLeft !== undefined && one.textLeft - one.left > ITEM_ALIGN_TOLERANCE_PT;
  return hangs && isAligned(one.left, two.left) && isAligned(one.textLeft, two.textLeft);
};

/** Whether `block` is the next paragraph of `item`: aligned on the item's text, which starts right of its marker. */
const continuesItem = (item: ListCandidate, block: ListCandidate): boolean =>
  item.left !== undefined &&
  item.textLeft !== undefined &&
  block.left !== undefined &&
  item.textLeft - item.left > ITEM_ALIGN_TOLERANCE_PT &&
  Math.abs(block.left - item.textLeft) <= ITEM_ALIGN_TOLERANCE_PT;
