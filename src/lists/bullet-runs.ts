/** THE SIMPLE BULLETED RUN: the lists a PDF draws with a marker of its own, read off the blocks' geometry. Moved out of
 *  `./list.ts` on 16/12/2026, when the run learned to keep an item cut into several blocks, a lone item and nesting.
 *  Decides: which consecutive paragraph blocks are the items of one bulleted (or lone-numbered) list, and at what depth.
 *  NOT here: the indented runs (`./list.ts#findListRuns`), how a run becomes document blocks (`paragraphs/pdf-paragraphs.ts`).
 *
 * A run of consecutive paragraph blocks is a list when ALL of these hold:
 *   - each item opens on a real bullet character that is a run of its own: not glued to its text, not a symbol-font
 *     letter (« x »). `BULLET_LEAD_CHARS` always; `TAB_LEAD_CHARS` (« o », the dashes) only set a TAB from their text;
 *   - OR every item opens on a lone number « 1. » / « 1) » of its own (`ORDERED_LEAD`), the numbers following exactly: an
 *     ORDERED simple run, published with the document's own numbers (`./list.ts#collectOrderedPieces`). Born 15/12/2026
 *     on 01-use-of-force p40. A run mixing bullets and numbers is none;
 *   - the items of one depth share one marker glyph, one marker x and one text x right of the marker; every wrapped line
 *     of an item is at its text x, never back at the marker x (each within `BULLET_RUN_MAX_DRIFT_PT`);
 *   - GUARD 1: no item carries its own glyph a second time (bullets laid out in two columns: « ▪ Safe Operations
 *     ▪ Delivery of high-quality… »). Another glyph inside an item is the author's text (23-inca p5: « … primitive
 *     • Sans précision », in the item of a « ▪ » list, 16/12/2026);
 *   - indentation is NOT required.
 * Anything else stays paragraphs, marker kept in the text.
 *
 * AN ITEM CUT INTO SEVERAL BLOCKS (16/12/2026). An unmarked block at exactly the item's text x, right under the item,
 * no farther than the list's own line spacing, goes on with that item, and the run goes on after it. Until 16/12 only
 * the LAST item could have one (« the tail »): an item cut in the middle of the run broke the run in two, and its
 * pieces published as paragraphs with the marker in the text, beside items of the same list published as items
 * (19-pmogo p8: items 1 and 4 literal, 2 and 3 list items; 14-policing fr p61; 17-canada-account p5). The cut comes
 * from the line reader (a wrapped line opening on a figure, « 14 services de police… »): the run mends it, the line
 * reader is not touched. The list's line spacing is the largest line pitch inside its own blocks, or else the pitch
 * between two items; with none to measure, the whole run is REJECTED (bias: abstain). A block farther than that is a
 * paragraph of its own and ends the run.
 *
 * A LONE ITEM (16/12/2026): a run of ONE bulleted item is a list when its marker stands a TAB from its text (at least one
 * font size, the measure `paragraphs/pdf-line-breaks.ts#isSubBulletUnder` reads a tab with). It is the end or the start
 * of a list cut by the page (14-policing fr p54, p70, p71; 15-trousse p5). A lone number stays a paragraph: an ordered
 * list counts, and one number counts nothing. A lone dash too (`NEVER_ALONE`).
 *
 * WRITTEN LIMIT (16/12/2026): a lone item whose next block goes on with it has no spacing to measure the join against,
 * so it abstains (19-pmogo p10: « o Supervise … (PMOGO) » then « à la CLCC. », the « o » kept in the text).
 *
 * NESTING (16/12/2026): an item whose marker stands at or past the previous item's TEXT x opens a deeper level (« o »
 * under « • », « ▪ » under « o »: 14-policing fr p84, 19-pmogo p8-p11); an item back at an open level's marker x closes
 * the deeper ones. An item at any other x ends the run. An ordered simple run does not nest.
 *
 * BULLET_RUN_MAX_DRIFT_PT = 1 pt, starting value to calibrate (the coordinate noise of `SAME_LINE_PT`). Measured over
 * 51 French and English PDFs: 84 runs (318 items) kept, every marker, text and wrapped line within 1 pt; the 14 runs
 * rejected fail on wrapped lines that are not at the text x (12), on item texts at 86.2 against 89.5 pt (1) and on a
 * bullet glued to its text (1); two of them also hold a bullet line inside an item.
 */
import { computeMaximum } from "../util";
import { hasDashItemAgain, ITEM_DASHES } from "./dashed-items";
import { LOOSE_INDENT_MAX_EM, SAME_LINE_PT } from "./rules";

const BULLET_RUN_MAX_DRIFT_PT = SAME_LINE_PT;
/** How much farther than the list's own line pitch a continuation may start, in points: the same noise. Starting value to calibrate. */
const BULLET_CONTINUATION_MAX_GAP_SLACK_PT = 1;
/** Two items at least, but for a bulleted lone item set a tab from its text (see above). */
const MIN_ITEMS = 2;

/** « → » since 15/12/2026 (04-nserc p15). « ➢ » since 16/12/2026: Word's arrow-head bullet, 11-pmogo-cra p19-p30, 55
 *  items published as paragraphs opening on « ➢ ». « ⮚ » since 17/12/2026: Wingdings' 0xD8 arrow-head as the N4384 table
 *  reads it, 49-GrandSoissons-RPQS p12 (four items kept as paragraphs). */
const BULLET_LEAD_CHARS: ReadonlySet<string> = new Set(["•", "▪", "◦", "‣", "●", "◼", "→", "➢", "⮚"]);
/** Characters that are a bullet only set a TAB from their text (16/12/2026): Word's second-level « o » (Courier New), and
 *  the dashes (25-13-nsi p1: « − » then 18 pt to « les données »); the middle dot « · » since 17/12/2026 (49-GrandSoissons
 *  p16: « · » then 35.4 pt to « Les 30 points », a separator anywhere else). Against them, a plain space: « o » is a word in four
 *  languages of the corpus, a dash opens a sentence or a timeline (`./list.ts#DASH`, whose glued dash stays out). */
const TAB_LEAD_CHARS: ReadonlySet<string> = new Set(["o", "·", ...ITEM_DASHES]);
/** The dashes and the middle dot of `TAB_LEAD_CHARS`: never an item ALONE. A lone dash set apart is as often a scan's noise (« - ROBERT »,
 *  Dominion-Saw-Works p5, an OCR text layer) or a press release's « -30- » as an item (16/12/2026). */
const NEVER_ALONE: ReadonlySet<string> = new Set([...ITEM_DASHES, "·"]);
/** A lone number with its separator, as a run of its own: the marker of an ordered simple run. */
const ORDERED_LEAD = /^(\d{1,2})[.)]$/u;

/**
 * A MARKER A LETTER CHECK COUNTS: Word's « o » is a letter of the page, and the list that takes its item removes it
 * (06-sshrcs p76, 18/12/2026: three « o » items, three letters called lost). Such a removal is DECLARED
 * (`model/pdf-conservation-source.ts#deliberateRemovals`); a bullet, a dash or « · » holds no letter, so no check looks for
 * it. A number is not declared: the ordered list writes it back.
 */
export const isLetterMarker = (marker: string): boolean => /\p{L}/u.test(marker);

/** A text that is one simple-run marker and nothing else: a bullet of `BULLET_LEAD_CHARS` or a lone number. */
export const isSimpleRunMarker = (text: string): boolean => BULLET_LEAD_CHARS.has(text) || ORDERED_LEAD.test(text);

/** The pieces of a line `readBlockLayout` needs: its text, left edge, baseline (decreasing down the page), its first two
 *  items and its font size. */
export interface BlockLine {
  text: string;
  left: number;
  y: number;
  lead?: { text: string; nextLeft: number };
  fontSize?: number;
}

/** Does this line open on a bullet of its own, set a TAB from its text? The test of a lone item and of `TAB_LEAD_CHARS`;
 *  the line reader asks it too (`paragraphs/pdf-paragraphs.ts#junctionOf`): such a line opens a paragraph. */
export const opensOnTabbedBullet = (line: BlockLine): boolean => {
  const leadText = line.lead?.text.trim();
  return (
    leadText !== undefined &&
    (BULLET_LEAD_CHARS.has(leadText) || TAB_LEAD_CHARS.has(leadText)) &&
    line.text.trimStart().startsWith(leadText) &&
    isTabbed(line)
  );
};

/** Does `line` stand LEFT of the bullet `previous` opens on, set a tab from its text? It cannot be that item's wrap: a
 *  wrapped line stands at the item's text or back at its bullet, never further left (17/12/2026, 51-Programme p6: the
 *  sub-heading « Démonstrations » at 82.2 pt under « − Représenter … d'un point. », dash at 88.7 pt, read as its wrap).
 *  The line reader asks it (`paragraphs/pdf-paragraphs.ts#junctionOf`): such a line opens a paragraph. */
export const outdentsUnderTabbedItem = (previous: BlockLine, line: BlockLine): boolean =>
  opensOnTabbedBullet(previous) && line.left < previous.left - BULLET_RUN_MAX_DRIFT_PT;

/** Does `line` stand BETWEEN the bullet `previous` opens on, set a tab from its text, and that text: at neither? (18/12/2026,
 *  51-Programme p6: « Contenus » at 85.3 and 82.2 pt, the bullet at 70.8, its text at 88.8.) Not enough on its own: a
 *  loose hanging indent stands there too (40-School-Improvement, 3.8 pt before the text, `LOOSE_INDENT_MAX_EM`), so the
 *  line reader asks for a second reading (`paragraphs/pdf-line-breaks.ts#isSubHeadingUnderBullet`). */
export const standsBetweenTabbedBulletAndText = (previous: BlockLine, line: BlockLine): boolean =>
  opensOnTabbedBullet(previous) &&
  previous.lead !== undefined &&
  line.left > previous.left + BULLET_RUN_MAX_DRIFT_PT &&
  line.left < previous.lead.nextLeft - BULLET_RUN_MAX_DRIFT_PT;

/**
 * A TAB AFTER THE MARKER: the marker's left to its text's left, in font sizes. Starting value to calibrate: 1, the measure
 * `paragraphs/pdf-line-breaks.ts#isSubBulletUnder` already reads a tab with. Measured 16/12/2026 on the review's pages:
 * items 18.0 pt at 10 to 12 pt (1.5 to 1.8 sizes: 19-pmogo, 14-policing fr, 11-pmogo-cra, 25-13-nsi), « o » items 36.0
 * pt at 12 pt (3 sizes, 01-use-of-force); against them, a word and its space, under 1 size for a one-letter word.
 */
const TAB_MIN_FONT_SIZES = 1;

const isTabbed = (line: BlockLine): boolean =>
  line.lead !== undefined &&
  line.fontSize !== undefined &&
  line.lead.nextLeft - line.left >= TAB_MIN_FONT_SIZES * line.fontSize;

export interface BlockGeometry {
  firstLeft: number;
  /** Every line's left edge, the first included. */
  lefts: number[];
  /** Baseline of the first line, and of the last. */
  firstY: number;
  lastY: number;
  /** The largest distance between two consecutive lines of the block; absent for a one-line block. */
  pitch?: number;
}

export interface BulletLead {
  /** The marker as written: one glyph, or a lone number. */
  glyph: string;
  /** How many characters of the block's text the marker and the blanks after it take. */
  length: number;
  markerLeft: number;
  textLeft: number;
  /** The marker stands at least one font size from its text. */
  isTabbed: boolean;
  /** The left edge of every line after the first. */
  continuationLefts: number[];
  /** The item's own glyph again, after the first one, anywhere in the block. */
  hasSecondBullet: boolean;
  /** The number of a lone-number marker (`ORDERED_LEAD`); absent on a bullet. */
  value?: number;
  /** The first line's font size; absent when unknown. */
  fontSize?: number;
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
    lefts: lines.map((line) => line.left),
    firstY: firstLine.y,
    lastY: lastLine.y,
    ...(pitches.length > 0 ? { pitch: computeMaximum(pitches, (pitch) => pitch) } : {}),
  };
  const leadText = firstLine.lead?.text.trim();
  const number = leadText === undefined ? null : ORDERED_LEAD.exec(leadText);
  const opened = firstLine.text.trimStart();
  if (
    lines.some((line) => isContentsLine(line.text)) ||
    firstLine.lead === undefined ||
    leadText === undefined ||
    !opened.startsWith(leadText) ||
    !(BULLET_LEAD_CHARS.has(leadText) || number !== null || (TAB_LEAD_CHARS.has(leadText) && isTabbed(firstLine)))
  )
    return { geometry };
  const afterLead = opened.slice(leadText.length);
  // A dash before a number is a minus sign, never an item (`./dashed-items.ts`).
  if (ITEM_DASHES.has(leadText) && /^\s*\d/u.test(afterLead)) return { geometry };
  const textAfterLead = [afterLead, ...lines.slice(1).map((line) => line.text)].join(" ");
  return {
    geometry,
    bullet: {
      glyph: leadText,
      length: firstLine.text.length - afterLead.trimStart().length,
      markerLeft: firstLine.left,
      textLeft: textLeftOf(firstLine.left, firstLine.lead.nextLeft, lines.slice(1)),
      isTabbed: isTabbed(firstLine),
      continuationLefts: lines.slice(1).map((line) => line.left),
      hasSecondBullet: hasGlyphAgain(textAfterLead, leadText),
      ...(firstLine.fontSize === undefined ? {} : { fontSize: firstLine.fontSize }),
      ...(number === null ? {} : { value: Number(number[1]) }),
    },
  };
}

/**
 * WHERE AN ITEM'S TEXT STANDS: where the first line goes on after the marker, unless every wrapped line stands at one x
 * LEFT of it, and right of the marker: then the wrapped lines say it. The first word set a few points further than its
 * own hanging indent (a blank before it) is the same item (14-policing fr p74, 16/12/2026: « • Menace imminente » at
 * 111.4 pt, its wrapped line and the three other items at 108.0 pt; the run was refused whole). A wrapped line back at
 * the marker is no hanging indent, and the rule's own check refuses it.
 */
const textLeftOf = (markerLeft: number, afterMarker: number, wrapped: readonly BlockLine[]): number => {
  const first = wrapped[0]?.left;
  return first !== undefined &&
    first < afterMarker - BULLET_RUN_MAX_DRIFT_PT &&
    first > markerLeft + BULLET_RUN_MAX_DRIFT_PT &&
    wrapped.every((line) => isNear(line.left, first))
    ? first
    : afterMarker;
};

/** The glyph again in the text: a symbol anywhere; a letter or a dash only as a word of its own, blank on both sides.
 *  After a lone number, any bullet glyph. */
const hasGlyphAgain = (text: string, glyph: string): boolean => {
  if (ORDERED_LEAD.test(glyph)) return [...BULLET_LEAD_CHARS].some((bullet) => text.includes(bullet));
  if (ITEM_DASHES.has(glyph)) return hasDashItemAgain(text, glyph);
  return TAB_LEAD_CHARS.has(glyph) ? ` ${text} `.includes(` ${glyph} `) : text.includes(glyph);
};

/** What the run reads of a block: the bullet and geometry `readBlockLayout` gave, and whether a marker was read. */
export interface BulletRunCandidate {
  marker?: unknown;
  /** Set off the segment's body margin (`./list.ts#ListCandidate`); absent, unknown. */
  isIndented?: boolean;
  geometry?: BlockGeometry;
  bullet?: BulletLead;
}

export interface BulletRun {
  /** First block of the run, and its last, continuations included. */
  start: number;
  end: number;
  /** One entry per item: its marked block, then the blocks that go on with it. */
  items: number[][];
  /** The depth of each item, 0 outermost; absent when every item is at depth 0. */
  depths?: number[];
  /** Every item opens on a lone number, and the numbers follow. */
  isOrdered: boolean;
}

const isNear = (a: number, b: number): boolean => Math.abs(a - b) <= BULLET_RUN_MAX_DRIFT_PT;

/** The largest value of a list, or `undefined` for an empty one. */
const largestOf = (values: readonly number[]): number | undefined =>
  values.length > 0 ? computeMaximum(values, (value) => value) : undefined;

interface Level {
  glyph: string;
  markerLeft: number;
  textLeft: number;
}

interface PendingItem {
  index: number;
  depth: number;
  continuations: number[];
}

/** The depth of `lead` after the items read so far, opening or closing levels; `undefined` when it fits none. */
const depthOf = (lead: BulletLead, levels: Level[], isNumbered: boolean): number | undefined => {
  const open = levels.findIndex((level) => isNear(level.markerLeft, lead.markerLeft));
  if (open >= 0) {
    levels.length = open + 1;
    return open;
  }
  const deepest = levels[levels.length - 1];
  if (isNumbered || deepest === undefined || lead.markerLeft < deepest.textLeft - BULLET_RUN_MAX_DRIFT_PT)
    return undefined;
  levels.push({ glyph: lead.glyph, markerLeft: lead.markerLeft, textLeft: lead.textLeft });
  return levels.length - 1;
};

/** Is `candidate` an unmarked block at the item's text x, every line there, below the block before it? */
const continuesAt = (candidate: BulletRunCandidate, before: BulletRunCandidate, textLeft: number): boolean =>
  candidate.marker === undefined &&
  candidate.bullet === undefined &&
  candidate.geometry !== undefined &&
  before.geometry !== undefined &&
  candidate.geometry.lefts.every((left) => isNear(left, textLeft)) &&
  before.geometry.lastY - candidate.geometry.firstY > 0;

/**
 * A FLUSH LINE BETWEEN TWO ITEMS (17/12/2026, family « flush bullets » above): an unmarked block at the body margin, at
 * the item's marker x, set right under the item and nearer to it than to the next item, which opens on the same glyph at
 * the same x. 49-GrandSoissons-RPQS p4: « • Existence d'un schéma de distribution … Non » then « au sens de l'article
 * L2224-7-1 du CGCT » 12.6 pt below at the bullet's x (42.5 pt), the next « • » item 25.3 pt below it; the line came out
 * as a paragraph between two lists. Two readings: the place (the item's marker x, the body margin: a flush wrap) and the
 * spacing (it hangs on the item above, not on the next one). A block after the LAST item is never taken: nothing tells
 * it from the paragraph after the list.
 */
const continuesFlushBetween = (candidates: readonly BulletRunCandidate[], index: number, item: BulletLead): boolean => {
  const block = candidates[index]!;
  const before = candidates[index - 1]?.geometry;
  const next = candidates[index + 1];
  const here = block.geometry;
  if (here === undefined || before === undefined || next?.bullet === undefined || next.geometry === undefined)
    return false;
  const above = before.lastY - here.firstY;
  return (
    block.marker === undefined &&
    block.bullet === undefined &&
    block.isIndented === false &&
    item.isTabbed &&
    next.bullet.glyph === item.glyph &&
    isNear(next.bullet.markerLeft, item.markerLeft) &&
    here.lefts.every((left) => isNear(left, item.markerLeft)) &&
    above > 0 &&
    above < here.lastY - next.geometry.firstY - BULLET_CONTINUATION_MAX_GAP_SLACK_PT
  );
};

/** The items from `start`: consecutive marked blocks of one kind, each with the blocks that go on with it.
 *  `misplaced`: the reading stopped on an item of the same kind at an x no level holds. */
const collectItems = (
  candidates: readonly BulletRunCandidate[],
  start: number,
): { items: PendingItem[]; misplaced: boolean } => {
  const opening = candidates[start]!.bullet!;
  const isNumbered = opening.value !== undefined;
  const levels: Level[] = [{ glyph: opening.glyph, markerLeft: opening.markerLeft, textLeft: opening.textLeft }];
  const items: PendingItem[] = [{ index: start, depth: 0, continuations: [] }];
  for (let index = start + 1; index < candidates.length; index++) {
    const candidate = candidates[index]!;
    const lead = candidate.bullet;
    const last = items[items.length - 1]!;
    if (lead !== undefined) {
      // Another kind of marker, or a marker left of the run's first one (an outer list resuming under sub-items the page
      // opened on, 01-use-of-force p62): another run starts there.
      if ((lead.value !== undefined) !== isNumbered || lead.markerLeft < opening.markerLeft - BULLET_RUN_MAX_DRIFT_PT)
        break;
      const depth = depthOf(lead, levels, isNumbered);
      if (depth === undefined) return { items, misplaced: true };
      items.push({ index, depth, continuations: [] });
    } else if (
      continuesAt(candidate, candidates[index - 1]!, candidates[last.index]!.bullet!.textLeft) ||
      continuesFlushBetween(candidates, index, candidates[last.index]!.bullet!)
    )
      last.continuations.push(index);
    else break;
  }
  return { items, misplaced: false };
};

/** The list's line spacing: the largest pitch inside its blocks, else the largest pitch between two items. */
const spacingOf = (candidates: readonly BulletRunCandidate[], items: readonly PendingItem[]): number | undefined => {
  const blocks = items.flatMap((item) => [item.index, ...item.continuations]);
  const inside = blocks.flatMap((index) => candidates[index]!.geometry?.pitch ?? []);
  const between = items.slice(1).flatMap((item) => {
    const above = candidates[item.index - 1]?.geometry;
    const below = candidates[item.index]!.geometry;
    return above === undefined || below === undefined ? [] : [above.lastY - below.firstY].filter((gap) => gap > 0);
  });
  return largestOf(inside) ?? largestOf(between);
};

/** The items up to the first continuation farther than the spacing (that block and what follows are left out). */
const cutAtFarContinuation = (
  candidates: readonly BulletRunCandidate[],
  items: readonly PendingItem[],
  spacing: number,
): PendingItem[] => {
  const kept: PendingItem[] = [];
  for (const item of items) {
    const near: number[] = [];
    for (const index of item.continuations) {
      const gap = candidates[index - 1]!.geometry!.lastY - candidates[index]!.geometry!.firstY;
      if (gap > spacing + BULLET_CONTINUATION_MAX_GAP_SLACK_PT) {
        kept.push({ ...item, continuations: near });
        return kept;
      }
      near.push(index);
    }
    kept.push(item);
  }
  return kept;
};

/**
 * FAMILY « LOOSE HANGING INDENT » (17/12/2026). Word may set an item's text a few points off its hanging indent: the tab
 * after the bullet stops short of the indent, or one item's text sits at the indent and the next one's before it.
 * 40-School-Improvement p1-p2: bullets at 72.0 pt, texts at 86.2 or 89.5 or 90.0 pt, wrapped lines at 86.2 or 90.0 pt
 * (3.8 pt, 0.32 em at 12 pt); every one of its 33 items was thrown back to a paragraph, the « • » kept as a character.
 * CONDITION: the items of one level still share their glyph and their marker x (`BULLET_RUN_MAX_DRIFT_PT`: the two
 * readings that make the run); an item's text and its wrapped lines stand within `LOOSE_INDENT_MAX_EM` of the level's text
 * x, and every wrapped line stays more than that right of the marker (a line back under the marker is no hanging indent).
 * LOOSE_INDENT_MAX_EM = 0.5, starting value to calibrate. Measured 17/12/2026: kept, 40-School-Improvement 0.27 to 0.32
 * em; refused before by the 1 pt rule and still refused (`marker-lists.fixtures.test.ts`, before/after over the 193
 * fixture PDFs): wrapped lines back under the marker (0 em from the marker), a sub-paragraph indented under an item
 * (1.5 em and more past its text).
 */

/** A wrapped line within the slack of the item's text, and more than the slack right of its marker. */
const isLooseWrap = (lead: BulletLead, left: number, slack: number): boolean =>
  Math.abs(left - lead.textLeft) <= slack && left - lead.markerLeft > slack;

/** The slack of an item's text and wraps around its level's text x: half an em, never less than the coordinate noise. */
const looseSlackOf = (lead: BulletLead): number =>
  Math.max(BULLET_RUN_MAX_DRIFT_PT, LOOSE_INDENT_MAX_EM * (lead.fontSize ?? 0));

/**
 * FAMILY « FLUSH BULLETS » (17/12/2026), the page flow's twin of `tables/families/flush-cell-bullets.ts`: an item whose
 * wrapped lines go back under its bullet, not under its text. 49-GrandSoissons-RPQS p16: « · » at 42.5 pt, its text at
 * 77.9 pt, its wrapped lines at 42.5 pt; both items kept as paragraphs opening on « · ».
 * CONDITION, two readings that must agree: (1) the marker stands a TAB from its text (`isTabbed`) and every wrapped line
 * is at the marker's x (`BULLET_RUN_MAX_DRIFT_PT`); (2) the marker stands at the segment's body margin (the block is not
 * indented, `./list.ts#ListCandidate`): the prose around is set where the wrapped lines are. Without (2), a line back
 * under a bullet is as likely a paragraph the line reader joined to the item, and the run abstains, as before.
 */
const isFlushItem = (lead: BulletLead, candidate: BulletRunCandidate): boolean =>
  lead.isTabbed &&
  candidate.isIndented === false &&
  lead.continuationLefts.length > 0 &&
  lead.continuationLefts.every((left) => isNear(left, lead.markerLeft));

/** Do the items hold the rule: per depth one glyph, one marker x, one text x right of the marker, wrapped lines at the
 *  text x, no own glyph twice; numbers that follow; enough items? */
const isSimpleRun = (
  candidates: readonly BulletRunCandidate[],
  items: readonly PendingItem[],
  /** Read one item alone, whatever its glyph: the test of a lone item that repeats a list (`findBulletRuns`). */
  isLoneEcho = false,
): boolean => {
  const leads = items.map((item) => candidates[item.index]!.bullet!);
  const first = leads[0]!;
  const enough =
    isLoneEcho ||
    items.length >= MIN_ITEMS ||
    (first.value === undefined && first.isTabbed && !NEVER_ALONE.has(first.glyph));
  const levelOf = new Map<number, BulletLead>();
  return (
    enough &&
    (first.value === undefined || leads.every((lead, k) => lead.value === first.value! + k)) &&
    items.every((item, k) => {
      const lead = leads[k]!;
      const level = levelOf.get(item.depth) ?? lead;
      levelOf.set(item.depth, level);
      const slack = looseSlackOf(lead);
      return (
        (lead.value !== undefined || lead.glyph === level.glyph) &&
        isNear(lead.markerLeft, level.markerLeft) &&
        Math.abs(lead.textLeft - level.textLeft) <= slack &&
        lead.textLeft - lead.markerLeft > BULLET_RUN_MAX_DRIFT_PT &&
        (lead.isTabbed || !TAB_LEAD_CHARS.has(lead.glyph)) &&
        !lead.hasSecondBullet &&
        (lead.continuationLefts.every((left) => isNear(left, lead.textLeft)) ||
          lead.continuationLefts.every((left) => isLooseWrap(lead, left, slack)) ||
          isFlushItem(lead, candidates[item.index]!))
      );
    })
  );
};

/** The run starting at `start` and the index to read on from; `lone`: a refused lone bulleted item, well formed. */
const readRun = (
  candidates: readonly BulletRunCandidate[],
  start: number,
): { run?: BulletRun; next: number; lone?: number } => {
  const { items: collected, misplaced } = collectItems(candidates, start);
  const lastOf = (items: readonly PendingItem[]): number => {
    const last = items[items.length - 1]!;
    return last.continuations[last.continuations.length - 1] ?? last.index;
  };
  // Two readings disagree on where the items stand: abstain on every marked block in a row (bias: no list).
  if (misplaced) {
    let next = lastOf(collected) + 1;
    while (candidates[next]?.bullet !== undefined) next++;
    return { next };
  }
  const hasContinuation = collected.some((item) => item.continuations.length > 0);
  const spacing = spacingOf(candidates, collected);
  if (hasContinuation && spacing === undefined) return { next: lastOf(collected) + 1 };
  const items = spacing === undefined ? collected : cutAtFarContinuation(candidates, collected, spacing);
  const next = lastOf(items) + 1;
  if (!isSimpleRun(candidates, items)) {
    // A lone number counts nothing: it never echoes a list.
    const isLone =
      items.length === 1 && items[0]!.continuations.length === 0 && candidates[start]!.bullet!.value === undefined;
    return isLone && isSimpleRun(candidates, items, true) ? { next, lone: start } : { next };
  }
  const depths = items.map((item) => item.depth);
  return {
    next,
    run: {
      start,
      end: next - 1,
      items: items.map((item) => [item.index, ...item.continuations]),
      ...(depths.some((depth) => depth > 0) ? { depths } : {}),
      isOrdered: candidates[start]!.bullet!.value !== undefined,
    },
  };
};

/**
 * A LONE ITEM THAT REPEATS ITS SEGMENT'S LIST (17/12/2026). A lone dash or a lone untabbed bullet stays a paragraph
 * (`NEVER_ALONE`, `TAB_MIN_FONT_SIZES`): alone, it is as often noise as an item. When a list of the same segment, kept by the
 * rule, has an item with the SAME glyph, marker x and text x (`BULLET_RUN_MAX_DRIFT_PT`), the two readings agree and the
 * lone one is an item too. 282-dsfa p4: « - [Beschreibung des Zwecks …] » alone under its heading, two « - » items at
 * 74.7 / 92.7 pt under the heading above, published as a list; the lone one kept its dash as a character.
 */
const echoesARun = (candidates: readonly BulletRunCandidate[], runs: readonly BulletRun[], index: number): boolean => {
  const lead = candidates[index]!.bullet!;
  return runs.some((run) =>
    run.items.some(([item]) => {
      const other = candidates[item!]!.bullet!;
      return (
        other.glyph === lead.glyph && isNear(other.markerLeft, lead.markerLeft) && isNear(other.textLeft, lead.textLeft)
      );
    }),
  );
};

/** The simple bulleted runs among consecutive blocks: see the rule above. */
export function findBulletRuns(candidates: readonly BulletRunCandidate[]): BulletRun[] {
  const runs: BulletRun[] = [];
  const lone: number[] = [];
  let index = 0;
  while (index < candidates.length) {
    if (candidates[index]!.bullet === undefined) {
      index++;
      continue;
    }
    const read = readRun(candidates, index);
    if (read.run !== undefined) runs.push(read.run);
    if (read.lone !== undefined) lone.push(read.lone);
    index = read.next;
  }
  const echoes = lone
    .filter((item) => echoesARun(candidates, runs, item))
    .map((item): BulletRun => ({ start: item, end: item, items: [[item]], isOrdered: false }));
  return [...runs, ...echoes].sort((a, b) => a.start - b.start);
}
