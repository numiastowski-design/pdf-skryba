/** Which items form one visual line, and what that line measures: its text, its runs, its edges, its widest inner gap.
 *  NOT here: what a SUITE of lines means — paragraphs, headings, lists (`paragraphs/pdf-paragraphs.ts`) — nor the order a
 *  page in bands is read in (`reading/pdf-bands.ts`). */

import { computeMaximum, computeMinimum } from "../util";
import type { ImageRef } from "doc-ir";
import { groupByBaseline } from "../layout";
import { findDominantSizeByCharacters } from "../layout";
import { reseatPageListMarkers } from "../lists";
import { isLoweredIndex, isRaisedCall, reseatPageSuperscripts } from "../superscript";
import type { Line, PositionedItem, TextRun } from "../model";

/** Two items of the page are on the same visual line when their baselines are less than this many points apart.
 *
 *  Written limit: a price set 1.2 pt under its line in a price list becomes a line of its own. No text is lost, and
 *  one document is not enough to move the tolerance. */
export const SAME_LINE_TOLERANCE = 1;

/** The page's lines: items of empty text dropped, grouped by baseline, each raised smaller item reseated onto the line
 *  below it (`superscript/`) and each lone list marker onto its item (`lists/`), with the page flow's rules; every line
 *  sorted by x. */
const reseatedPageLines = <T extends PositionedItem>(items: readonly T[]): T[][] => {
  const sizeOf = (item: T): number => item.fontSize;
  const grouped = groupByBaseline(
    items.filter((item) => item.text.length > 0),
    SAME_LINE_TOLERANCE,
  );
  return reseatPageListMarkers(reseatPageSuperscripts(grouped, sizeOf), sizeOf).map((group) =>
    [...group].sort((a, b) => a.x - b.x),
  );
};

/** See `Line.maxInnerGap`. The items are sorted by x coordinate — the order of the content stream says nothing about the
 *  layout. Also returns where the text resumes after that gap (`Line.valueStart`). */
const innerGapOf = (items: readonly PositionedItem[]): { gap: number; end?: number } => {
  const size = items[0]?.fontSize ?? 0;
  if (items.length < 2 || !(size > 0)) return { gap: 0 };
  const sorted = [...items].sort((a, b) => a.x - b.x);
  let widest = 0;
  let end: number | undefined;
  for (let index = 1; index < sorted.length; index++) {
    const gap = sorted[index]!.x - (sorted[index - 1]!.x + sorted[index - 1]!.width);
    if (gap > widest) {
      widest = gap;
      end = sorted[index]!.x;
    }
  }
  return end === undefined ? { gap: widest / size } : { gap: widest / size, end };
};

/** The text of a run that carries ONLY a bitmap marker: nothing. The picture is the run; it survives its empty text
 *  through the filter of `paragraphs/pdf-paragraphs.ts#inlinesFromRuns`, which keeps every run that carries a marker. */
const EMPTY_MARKER_TEXT = "";

/**
 * A GAP WIDER THAN THIS, between two items that carry no whitespace at their junction, IS A WORD BREAK: the line gets a
 * space there. In units of font size (the larger of the two items'); the font's own space width is not available on a
 * run. Two values: one for two items of ONE size, one across a size change.
 *
 * Starting values to calibrate, between two populations measured as the code DECIDES on them — adjacent non-blank items
 * of one `groupItemsIntoLines` line, no whitespace between them: inside a word (kerning, a font switch mid-word, a run
 * split, a decomposed ligature) up to 0.08 em; between words from 0.278 em up on that sample, and DOWN TO 0.106 em in a
 * PowerPoint brochure set tight (sd-3764044 p2, « la » | « nationalité », « des » | « entreprises », measured 12/12/2026).
 *
 * ONE SIZE: 0.1 since 12/12/2026 (was 0.15), the value a run already uses between its own glyphs
 * (`./rules.ts#PAGE_RUN_RULES`, `wordGapEm`): one gap, read the same whether the producer closed a run there or not.
 * Over 133 PDFs: those words, « 1. Confirmer » (livret p9) and « 11- Nov » (like its neighbours « 7- Oct ») separated.
 * ACROSS A SIZE CHANGE: 0.15 kept. The em is the larger size's, so a small item's gap reads small: a note letter « a »
 * before its note (« ᵃAwards », joined on purpose, `./pdf-lines.sup.test.ts`) and a raised degree sign (« T [∘ C] »)
 * sit between 0.1 and 0.15 em, and the lower value spaced them.
 * An emoji then its word, or a list number then its text, may lie between the two populations.
 */
const WORD_GAP_EM = 0.1;
const SIZE_CHANGE_WORD_GAP_EM = 0.15;

/** Two sizes closer than this share of the larger are one size (float noise of composed matrices). */
const SAME_SIZE_SHARE = 0.02;

/** The separator a line puts BEFORE `group[i]`: a space when the document leaves a word-sized gap and no whitespace of
 *  its own (see `WORD_GAP_EM`).
 *
 *  WRITTEN LIMIT: a form with ONE LETTER PER BOX is published letter-spaced: the runs put a space item between two
 *  boxes, and the line keeps the document's whitespace. No letter is lost, but the words cannot be found as words.
 *
 *  WRITTEN LIMIT: two texts painted on one baseline with no gap and no space between them stay glued. There is no space
 *  and no gap to restore, so a repair would INVENT a character the document does not have; a second, independent reading
 *  with the same rule reads one word too. Two readings agree, so we abstain.
 *  A WEIGHT CHANGE WAS TRIED AS THE SECOND READING AND REFUTED: among the junctions this function joins with no space,
 *  those that change weight are almost all inside a word or against punctuation, not word boundaries. */
export const separatorBefore = (group: readonly PositionedItem[], i: number): string => {
  const previous = group[i - 1];
  const item = group[i]!;
  if (previous === undefined || previous.text.length === 0 || /\s$/u.test(previous.text) || /^\s/u.test(item.text))
    return "";
  const gap = item.x - (previous.x + previous.width);
  const em = Math.max(previous.fontSize, item.fontSize);
  const isOneSize = Math.abs(previous.fontSize - item.fontSize) <= SAME_SIZE_SHARE * em;
  const wordGap = isOneSize ? WORD_GAP_EM : SIZE_CHANGE_WORD_GAP_EM;
  // Two texts drawn ON TOP of each other on one baseline (an item starting more than an em inside the one before) are
  // two words: a kerning overlap is a fraction of an em, never this.
  return gap > wordGap * em || gap < -em ? " " : "";
};

/** An item's text cut at its link spans, in order: the parts without a link carry no `href`. */
const linkPieces = (item: PositionedItem): { text: string; href?: string }[] => {
  const spans = item.links ?? [];
  if (spans.length === 0) return [{ text: item.text }];
  const pieces: { text: string; href?: string }[] = [];
  let at = 0;
  for (const span of spans) {
    if (span.start > at) pieces.push({ text: item.text.slice(at, span.start) });
    pieces.push({ text: item.text.slice(span.start, span.end), href: span.href });
    at = span.end;
  }
  if (at < item.text.length) pieces.push({ text: item.text.slice(at) });
  return pieces;
};

/**
 * GEOMETRIC READING ORDER, top to bottom then left to right: the grouping alone, without the text; the column
 * discriminant needs a line's items, not its string.
 *
 * Grouping the items IN CONTENT-STREAM ORDER, only CONSECUTIVE items of close ordinate, would depend on the producing
 * software, not on the layout: two pages of the SAME geometry would give different lines.
 *
 * WHAT THE SORT CLOSES: the gap in `paragraphsFromLines` is SIGNED (`previous.y - line.y`), so any emission that does not
 * descend the page would give a NEGATIVE gap, hence no paragraph break and a silent merge: a COLUMN change (jump back to
 * the top) would glue the last left line to the first right one, and two chart LABELS emitted out of order would merge.
 * After the sort the gap is always >= 0.
 *
 * WHAT IT DOES NOT CLOSE: INTERLEAVING. Two columns at the same ordinates stay one visual line, hence one mixed
 * paragraph; that needs a partition by band (`reading/pdf-bands.ts`).
 *
 * A total, deterministic sort in two steps rather than one tolerant comparator: a comparator that called two items 0.5 pt
 * apart "equal" is NOT transitive (a~b, b~c, a!~c), and `Array.sort` then has no guaranteed result. So: strict order,
 * group, then order inside each group.
 */
export const groupItemsIntoLines = <T extends PositionedItem>(pageItems: readonly T[]): T[][] => {
  // A TURNED RUN IS A LINE OF ITS OWN: written upwards beside a masthead, its length laid flat over a horizontal line
  // would make the reseating take that whole line for its superscript. A run written in a turned direction shares no
  // baseline with horizontal text. Turned runs are grouped into lines AMONG THEMSELVES, by the same baseline rule (turned
  // axis labels stay one line, as `pdf-columns.test.ts` pins), and each of their lines is placed at its own height among
  // the horizontal ones, after the line it falls under.
  const turned = reseatedPageLines(pageItems.filter((item) => item.isRotated === true));
  const lines = liftDropCaps(reseatedPageLines(pageItems.filter((item) => item.isRotated !== true)));
  for (const line of turned) {
    const y = line[0]!.y;
    const before = lines.findIndex((other) => other[0]!.y < y);
    lines.splice(before < 0 ? lines.length : before, 0, line);
  }
  return lines;
};

/**
 * A DROP CAP OPENS THE FIRST LINE IT OVERHANGS. The glyph sits on the baseline of the LAST line it spans, and the lines
 * above it, indented to its right, would come out before it. A drop cap is a glyph of one or two letters at least
 * `MIN_DROP_CAP_RATIO` times the body of the lines it overhangs; it moves to the head of the highest of those lines. A
 * large glyph with no indented line above it (a section number beside its title) and a whole word in a large size are
 * not drop caps.
 */
export const MIN_DROP_CAP_RATIO = 2;

const DROP_CAP_SHAPE = /^\p{L}\p{P}?$|^\p{L}{2}$/u;
const TWO_LETTERS_SHAPE = /^\p{L}{2}$/u;

/** A TWO-LETTER « cap » IS A WORD OF A TITLE when another ink item of its line is not body text, that is less than
 *  `MIN_DROP_CAP_RATIO` smaller than it: « Le » of a large title above a small kicker. A real drop cap shares its
 *  baseline with body lines only. The pieces of one letter (« C’ ») are not judged this way. */
const isTitleWord = (cap: PositionedItem, line: readonly PositionedItem[]): boolean =>
  TWO_LETTERS_SHAPE.test(cap.text.trim()) &&
  line.some((item) => item !== cap && item.text.trim() !== "" && item.fontSize * MIN_DROP_CAP_RATIO > cap.fontSize);

/** 🔴 THE DROP-CAP RULE, IN ONE PLACE. `page-plan/pdf-page-plan.ts` applies the same one to say which line a drop cap
 *  opens inside its own column; a rule written twice diverges, so the three pieces below are exported rather than
 *  copied. */
export const isDropCap = (cap: PositionedItem, line: readonly PositionedItem[]): boolean =>
  DROP_CAP_SHAPE.test(cap.text.trim()) && !isTitleWord(cap, line);

/** What the drop-cap rule reads of a line: where its ink starts and how large it is. */
export interface LineInk {
  /** The baseline of the line's first inked item. */
  y: number;
  left: number;
  /** The largest size of its inked items. */
  size: number;
}

/** The ink of a line, or `undefined` when it carries none. */
export const inkOfLine = (line: readonly PositionedItem[]): LineInk | undefined => {
  const ink = line.filter((item) => item.text.trim() !== "");
  if (ink.length === 0) return undefined;
  return {
    y: ink[0]!.y,
    left: computeMinimum(ink, (item) => item.x),
    size: computeMaximum(ink, (item) => item.fontSize),
  };
};

/** The line is overhung by the cap: baseline between the cap's baseline and its top, starting to the right of its left
 *  edge, in a body at most half its size (tested first: the cheapest refusal). The highest such line receives the cap. */
export const isOverhungBy = (cap: PositionedItem, ink: LineInk | undefined): boolean =>
  ink !== undefined &&
  ink.size * MIN_DROP_CAP_RATIO <= cap.fontSize &&
  ink.y > cap.y &&
  ink.y < cap.y + cap.fontSize &&
  ink.left > cap.x;

/** The most drop-cap candidates one CALL searches for — one call of `liftDropCaps` (items of a drop cap's shape,
 *  `isDropCap`) or one slice of `pdf-page-plan.ts#seatDropCaps` (`isCapOfColumn`): past it the call ABSTAINS, no cap
 *  moves. Each candidate searches every line above it (or of its column), so without a bound a hostile page of
 *  one-letter runs costs the square of its lines. Starting value to calibrate, between two populations: the real pages
 *  (197 reference PDFs, first 15 pages, 29/11/2026) — at most 55 candidates in one `liftDropCaps` call (`sd-5832532`
 *  page 2; p99 25) and 29 in one column of the plan (`Dominion-Saw-Works-1886`) — and the hostile page, one candidate
 *  per line, tens of thousands. */
export const MAX_DROP_CAP_CANDIDATES = 1_000;

/** The drop cap's size rule, the one place it is decided: a line of `size` is small enough beside `cap`
 *  (`MIN_DROP_CAP_RATIO`). Handed to the page plan as a function, never the value (seal review of 11/12/2026). */
export const isCapSizeOver = (cap: PositionedItem, size: number): boolean => size * MIN_DROP_CAP_RATIO <= cap.fontSize;

/** Each drop cap moved to the head of the highest line it overhangs; a line emptied by the move disappears. Past
 *  `MAX_DROP_CAP_CANDIDATES` candidates, no cap moves (the lines come back as given, empty ones left out). */
export const liftDropCaps = <T extends PositionedItem>(lines: T[][]): T[][] => {
  const out = lines.map((line) => [...line]);
  // The ink of each line, read ONCE and again only for the two lines a lift changes: the search then costs O(1) per
  // line, not a pass over its items.
  const inks = out.map(inkOfLine);
  let candidates = 0;
  for (const [lineIndex, line] of out.entries()) {
    for (const cap of [...line]) {
      if (!isDropCap(cap, out[lineIndex]!)) continue;
      candidates += 1;
      if (candidates > MAX_DROP_CAP_CANDIDATES) return lines.map((kept) => [...kept]).filter(isNotEmpty);
      const target = firstOverhungLine(inks, lineIndex, cap);
      if (target < 0) continue;
      out[lineIndex] = out[lineIndex]!.filter((item) => item !== cap);
      out[target]!.unshift(cap);
      inks[lineIndex] = inkOfLine(out[lineIndex]);
      inks[target] = inkOfLine(out[target]!);
    }
  }
  return out.filter(isNotEmpty);
};

/** The first of the lines before `end` that `cap` overhangs, or -1 (a loop: no copy of the prefix per candidate). */
const firstOverhungLine = (inks: readonly (LineInk | undefined)[], end: number, cap: PositionedItem): number => {
  for (let index = 0; index < end; index++) if (isOverhungBy(cap, inks[index])) return index;
  return -1;
};

const isNotEmpty = (line: readonly unknown[]): boolean => line.length > 0;

/** The items of a line without the whitespace-only ones at its start and its end (all of them when none holds a letter). */
const trimBlankEnds = (group: readonly PositionedItem[]): readonly PositionedItem[] => {
  const isInk = (item: PositionedItem): boolean => item.text.trim().length > 0;
  const first = group.findIndex(isInk);
  if (first < 0) return group;
  let last = group.length - 1;
  while (!isInk(group[last]!)) last--;
  return group.slice(first, last + 1);
};

/** The item of a line that stands on the line's baseline: the first ink item of the dominant size. */
const hostOf = (measured: readonly PositionedItem[], size: number): PositionedItem | undefined =>
  measured.find((item) => item.fontSize === size && item.text.trim() !== "");

/** ONE letter, with the punctuation its own item carries: « C », « C’ », never « Le ». A producer may draw « C’ » as ONE
 *  run, so a shape of exactly one letter would miss the very case this is written for. */
const ONE_LETTER_SHAPE = /^\p{L}\p{P}?$/u;

/**
 * A DROP CAP IS PUBLISHED IN BOLD, AND NOTHING ELSE IS DONE TO IT. It keeps its size, its width and its place.
 *
 * WHY NOTHING MORE. The document model offers no text size above normal that is not a heading, and the only other face
 * would be a monospace that reads as code. Bold is what is left.
 *
 * TRIED THEN REVERTED: bringing the glyph back to the body size and moving it flush against the word it opens. A VISUAL
 * LINE SPANS EVERY COLUMN OF THE PAGE: the letter's only line mate may stand in another column, so the letter was
 * reseated there, and the page's column reading braided from it.
 *
 * A letter SMALLER than the body is left alone: it is a note call, and its size is how `isRaisedCall` knows it.
 */
const dropCapOf = <T extends PositionedItem>(group: readonly T[], body: number): T | undefined => {
  const cap = group.find((item) => item.text.trim() !== "");
  return cap !== undefined && cap.fontSize > body && ONE_LETTER_SHAPE.test(cap.text.trim()) ? cap : undefined;
};

/** Whether a new piece goes on in the run `last`: no marker between them, and the same emphasis, link and raised call. */
const continuesRun = (
  last: TextRun | undefined,
  bold: boolean,
  italic: boolean,
  href: string | undefined,
  shift: Shift,
): boolean =>
  last !== undefined &&
  last.marker === undefined &&
  last.isBold === bold &&
  (last.isItalic === true) === italic &&
  last.href === href &&
  (last.isSuperscript === true) === (shift.isSuperscript === true) &&
  (last.isSubscript === true) === (shift.isSubscript === true);

/** Whether a piece is raised over its line or lowered under it, as its run says it; empty on the baseline. */
type Shift = Pick<TextRun, "isSuperscript" | "isSubscript">;
const ON_BASELINE: Shift = {};

const shiftOf = (
  item: PositionedItem,
  host: PositionedItem | undefined,
  hostSize: number,
  previous: PositionedItem | undefined,
): Shift => {
  if (isRaisedCall(item, host, hostSize)) return { isSuperscript: true };
  return isLoweredIndex(item, host, previous) ? { isSubscript: true } : ON_BASELINE;
};

/** The text a new run opens with: a space after a bitmap marker; nothing for a raised call, or for a link the previous
 *  run does not continue (a word-break space never goes inside a link it does not continue); else the line's
 *  separator. */
const leadingSeparator = (
  hasMarker: boolean,
  isShifted: boolean,
  continuesLink: boolean,
  separator: string,
): string => {
  if (hasMarker) return " ";
  if (isShifted || !continuesLink) return "";
  return separator;
};

/** `firstWordWidth` of a line and its `firstGroupWidth` (`model/pdf-model.ts#Line`), the group set only when it is
 *  wider than the word. */
const firstWordOf = (
  widthAt: (y: number, left?: number, unit?: "group") => number,
  y: number,
  left: number,
): { firstWordWidth: number; firstGroupWidth?: number } => {
  const firstWordWidth = widthAt(y, left);
  if (firstWordWidth <= 0) return { firstWordWidth };
  const group = widthAt(y, left, "group");
  // A second word adds at least its space: a group within a point of the word is the word, kerning aside.
  return group > firstWordWidth + 1 ? { firstWordWidth, firstGroupWidth: group } : { firstWordWidth };
};

/** The lines of grouped items, with their runs and measures. `isBold` is INJECTED rather than read here: emphasis comes
 *  from the font or from a stroked glyph, both read elsewhere. Without a predicate, everything is light. */
export const linesFromGroups = (
  groups: readonly PositionedItem[][],
  isBold: (item: PositionedItem) => boolean = () => false,
  firstWordWidthAt: (y: number, left?: number, unit?: "group") => number = () => 0,
  /** The bitmap marker placed just before this item (a legend badge). Injected like `isBold`: the geometry of
   *  the pictures comes from a second reading of the document, which this module need not know. */
  markerBefore: (item: PositionedItem) => ImageRef | undefined = () => undefined,
): Line[] =>
  groups
    .map((all) => {
      // A whitespace-only item at either end of a line contributes nothing: a blank run between two columns that share a
      // baseline would end the left line, and the paragraph joiner would add its own space. Between two letter items it
      // stays. A line made only of blanks keeps them.
      const group = trimBlankEnds(all);
      const runs: TextRun[] = [];
      const separators = group.map((_, index) => separatorBefore(group, index));
      const hostSize = dominantSize(group.filter((item) => item.text.trim() !== ""));
      const host = hostOf(group, hostSize);
      const leadingCap = dropCapOf(group, hostSize);
      for (const [index, item] of group.entries()) {
        const bold = isBold(item) || item === leadingCap;
        const italic = item.isItalic === true;
        const shift = shiftOf(item, host, hostSize, group[index - 1]);
        const separator = separators[index]!;
        // A bitmap MARKER goes before its label, as a piece of its own; it replaces nothing, the next word stays whole.
        // The space between them is the document's; it goes INTO the label's text rather than as a separate piece.
        const before = markerBefore(item);
        if (before !== undefined) runs.push({ text: EMPTY_MARKER_TEXT, isBold: false, marker: before });
        // The item's pieces, each with the link it carries (`pdf-links.ts`); one piece when it carries none.
        const pieces = linkPieces(item);
        const href = pieces[0]!.href;
        const last = runs[runs.length - 1];
        if (before === undefined && last !== undefined && continuesRun(last, bold, italic, href, shift))
          last.text += separator + pieces[0]!.text;
        else {
          const continuesLink = href === undefined || last?.href === href;
          const lead = leadingSeparator(before !== undefined, shift !== ON_BASELINE, continuesLink, separator);
          if (separator !== "" && lead === "" && before === undefined) {
            if (last !== undefined && last.marker === undefined && last.href === undefined) last.text += separator;
            else runs.push({ text: separator, isBold: false });
          }
          runs.push({
            text: lead + pieces[0]!.text,
            isBold: bold,
            ...(italic ? { isItalic: italic } : {}),
            ...(href !== undefined ? { href } : {}),
            ...shift,
          });
        }
        for (const piece of pieces.slice(1))
          runs.push({
            text: piece.text,
            isBold: bold,
            ...(italic ? { isItalic: italic } : {}),
            ...(piece.href !== undefined ? { href: piece.href } : {}),
            ...shift,
          });
      }
      // THE EDGES ARE MEASURED ON THE INKED TEXT, never on blank filler items, whose width may cover ALL the visual space
      // up to the next fragment: a line stopping short would be seen as full.
      const inked = group.filter((item) => item.text.trim().length > 0);
      const measured = inked.length > 0 ? inked : group;
      const firstWordEstimate = estimateFirstWord(inked[0]);
      const inner = innerGapOf(measured);
      const byX = [...inked].sort((a, b) => a.x - b.x);
      return {
        y: all[0]!.y,
        fontSize: dominantSize(measured),
        text: group.map((item, index) => separators[index]! + item.text).join(""),
        runs,
        left: computeMinimum(measured, (item) => item.x),
        right: computeMaximum(measured, (item) => item.x + item.width),
        // The first word of THIS line: measured from its own left edge, never from the leftmost column at that height.
        ...firstWordOf(
          firstWordWidthAt,
          all[0]!.y,
          computeMinimum(measured, (item) => item.x),
        ),
        ...(firstWordEstimate !== undefined ? { firstWordEstimate } : {}),
        maxInnerGap: inner.gap,
        ...(inner.end !== undefined ? { valueStart: inner.end } : {}),
        ...(byX.length >= 2 ? { lead: { text: byX[0]!.text, nextLeft: byX[1]!.x } } : {}),
        ...(leadingCap === undefined ? {} : { opensWithDropCap: true as const }),
        ...(byX.length > 0 ? { endFontSize: byX[byX.length - 1]!.fontSize, startFontSize: byX[0]!.fontSize } : {}),
        ...(group.some((item) => item.isRotated === true) ? { isRotated: true as const } : {}),
        ...(group.every((item) => item.isFurniture === true) ? { isFurniture: true as const } : {}),
      };
    })
    .map(settleSoftHyphens);

/** The soft hyphen, U+00AD. */
const SOFT_HYPHEN = String.fromCharCode(0xad);
const SOFT_HYPHEN_AT_END = new RegExp(String.raw`${SOFT_HYPHEN}(\s*)$`, "u");
const SOFT_HYPHENS = new RegExp(SOFT_HYPHEN, "gu");

/**
 * A SOFT HYPHEN THE DOCUMENT WRITES is invisible inside a line and goes; at the end of the line it is the hyphen of a cut
 * word and becomes « - », which the page-flow join reads as any other (`cut-words/cut-word.ts#isCutAcrossLines`). Left as
 * it was, it is the very character that join writes for a cut word (`CUT_MARK`), and the resolution of the document
 * turned it into a visible hyphen in the middle of a line (06/12/2026, `a-quick-guide-to-the-4cs-map.pdf` p1:
 * « 10--‐20 minutes » for the document's « 10-⟨U+00AD⟩‐20 »). Written limit: a table cell's text comes from the glyphs
 * (`tables/render/cell-text.ts`), not from these lines, and keeps its soft hyphens.
 */
const settleSoftHyphens = (line: Line): Line => {
  if (!line.text.includes(SOFT_HYPHEN)) return line;
  const settle = (text: string, isLineEnd: boolean): string =>
    (isLineEnd ? text.replace(SOFT_HYPHEN_AT_END, "-$1") : text).replace(SOFT_HYPHENS, "");
  let lastInked = line.runs.length - 1;
  while (lastInked >= 0 && line.runs[lastInked]!.text.trim().length === 0) lastInked -= 1;
  return {
    ...line,
    text: settle(line.text, true),
    runs: line.runs.map((run, index) => {
      const text = settle(run.text, index === lastInked);
      return text === run.text ? run : { ...run, text };
    }),
  };
};

/**
 * The first word's width, ESTIMATED by character count on the run that starts the line (see `Line.firstWordEstimate`,
 * which only the centred-pair decision reads):
 *
 *     estimate = run.width × wordChars / runChars
 *
 * The assumption is that every character of the run is equally wide. It is false letter by letter, and good enough for
 * the one question asked: against exact glyph advances, the estimate moves the wraps' ratio up, never across
 * `CENTRED_WRAP_RATIO`.
 */
const estimateFirstWord = (run: PositionedItem | undefined): number | undefined => {
  if (run === undefined || run.text.length === 0) return undefined;
  const word = run.text.trimStart().split(/\s/)[0] ?? "";
  return word.length === 0 ? undefined : (run.width * word.length) / run.text.length;
};

/**
 * THE SIZE OF A LINE IS THAT OF ITS TEXT, not that of its first glyph. A bullet may be drawn smaller than its text: read
 * on the FIRST fragment, every bulleted line would take the bullet's size, and as a size change opens a paragraph, each
 * list item would be cut IN THE MIDDLE OF A SENTENCE from its next line — wrong and invisible. The same size would also
 * enter the heading rule by size.
 *
 * The sizes are therefore weighed by the NUMBER OF CHARACTERS and the majority one is kept. On a tie, the larger: between
 * two halves, it is the one that carries the title.
 */
const dominantSize = <T extends { text: string; fontSize: number }>(items: readonly T[]): number =>
  findDominantSizeByCharacters(
    items,
    (item) => item.text,
    (item) => item.fontSize,
  );

/** The lines of a page's items: grouped (`groupItemsIntoLines`), then measured (`linesFromGroups`). */
export const linesFromItems = (
  pageItems: readonly PositionedItem[],
  isBold?: (item: PositionedItem) => boolean,
  firstWordWidthAt?: (y: number, left?: number, unit?: "group") => number,
): Line[] => linesFromGroups(groupItemsIntoLines(pageItems), isBold, firstWordWidthAt);
