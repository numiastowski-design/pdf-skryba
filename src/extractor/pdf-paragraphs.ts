/** Where one paragraph ends and the next begins, which of them is a heading, and which consecutive ones form a list.
 *  Assembles the lists here (`groupLists`, `stripMarker`, `candidateOf`) from the run detection of `layout/list.ts`.
 *  NOT here: the predicates that separate two lines (`extractor/pdf-line-breaks.ts`), nor the heading scale itself
 *  (`layout/heading-sizes.ts`, `extractor/pdf-document-scale.ts`). */

/**
 * PDF has no paragraph markers in its content stream: "where does one paragraph end and the next begin" has to be
 * inferred from layout (a tagged PDF's structure tree is read for the order only, `pdf-reading-order.ts`). Two signals:
 *  1. A **font-size change** from the previous line always starts a new paragraph: headings and body text differ in
 *     size, and a caption or footer in a smaller size after body text does too.
 *  2. Within the SAME font size, a vertical gap large relative to that size also starts a new paragraph (catches
 *     same-style paragraph breaks a font-size change alone would not). The line-wrap gap of continuing text is about
 *     1.45 to 1.8 times the font size depending on the paragraph's own line spacing; `PARAGRAPH_BREAK_GAP_RATIO` sits
 *     above the highest of those with room to spare.
 *
 * A heading IS promoted from SIZE ALONE (document and page scales, `extractor/pdf-document-scale.ts`): text sizes
 * decide, faithful to the proportions of the page, even if that invents headings.
 */

import { formsHeadingBlock } from "./pdf-heading-blocks";
import { sideBlocksBelowTheirNeighbours } from "./pdf-side-blocks";
import { computeMaximum, computeMinimum } from "../lib/extent";
import type { ImageRef, Inline, InlineMark, IRBlock } from "doc-ir";
import { CUT_MARK, isCutAcrossLines } from "../layout/cut-word";
import type { HeadingLevel } from "../layout/heading-sizes";
import { findMode } from "../layout/mode";
import { SAME_LINE_PT } from "../layout/tolerances";
import { induceMarkers, readLeadingMarkerToken } from "../layout/induced-markers";
import {
  readBlockLayout,
  findBulletRuns,
  findItemTextLeft,
  findListRuns,
  readMarker,
  collectOrderedPieces,
  quantiseIndent,
  type ListCandidate,
  type Marker,
} from "../layout/list";
import { linesFromGroups } from "./pdf-lines";
import type { ImageCandidate, Line, PositionedItem, TextRun } from "./pdf-model";
import {
  continuesCentredLine,
  endsWithPageLeader,
  hangsFromMarker,
  isCentredPair,
  isDeliberateBreak,
  isWideForItsPitch,
  startsNewItem,
  stopsShortAfterMarker,
} from "./pdf-line-breaks";

/** Signal 2 of the module doc: a same-size gap wider than this many font sizes opens a paragraph. Starting value to
 *  calibrate. Exported for `pdf-cell-paragraphs.ts`, which asks the same question of the lines of a table cell: one
 *  value, read in both places. */
export const PARAGRAPH_BREAK_GAP_RATIO = 2.2;

/** The inline marks a run carries: strong, em, sup. */
const marksOf = (run: TextRun): InlineMark[] => [
  ...(run.isBold ? ["strong" as const] : []),
  ...(run.isItalic === true ? ["em" as const] : []),
  ...(run.isSuperscript === true ? ["sup" as const] : []),
];

/** The gathered runs become `Inline`s, neighbours of the same emphasis already merged: a bold label followed by its
 *  light value makes two inlines, not one per run. A run of empty text yields nothing, unless it carries a bitmap marker
 *  (its image alone must survive). */
const inlinesFromRuns = (runs: readonly TextRun[]): Inline[] =>
  runs
    .filter((run) => run.text.length > 0 || run.marker !== undefined)
    .map((run) => ({
      text: run.text,
      // A marker is never bold nor a link: it is a picture, not text.
      ...(run.marker === undefined && marksOf(run).length > 0 ? { marks: marksOf(run) } : {}),
      ...(run.marker !== undefined ? { image: run.marker } : {}),
      ...(run.marker === undefined && run.href !== undefined ? { href: run.href } : {}),
    }));

/** What a segment of lines is measured against: its right margin, its usual line gap and its body indent. */
interface SegmentMeasures {
  readonly marginRight: number;
  /** The median gap between two consecutive baselines. */
  readonly medianGap: number;
  readonly bodyIndent: number;
}

/** What the caller decides about headings (see the parameters of `paragraphsFromLines`). */
interface HeadingPolicy {
  readonly headingLevelOf: ((size: number) => HeadingLevel | undefined) | undefined;
  /** Smaller than the body of the page (`pdf-document-scale.ts#scaleOfPage`): the paragraph comes out as « Small text ». */
  readonly isSmallSize: ((size: number) => boolean) | undefined;
}

/** The paragraph being gathered. */
interface PendingParagraph {
  runs: TextRun[];
  /** The size of the paragraph being gathered. A change of size already opens a
   *  paragraph (see `junctionOf`), so all its lines share it. */
  size: number | undefined;
  /** The index of the FIRST line of the paragraph being gathered, and their count. */
  first: number;
  count: number;
}

/** The fewest gaps (so three lines) a segment needs for its median gap to be a yardstick. With ONE gap the median is
 *  that gap itself, so every gap feature of both lines reads 1.0 (« stuck to the next line »), and a short body segment
 *  would lose its real headings. */
const MIN_GAPS_FOR_MEDIAN = 2;

/** The median gap between two consecutive baselines, or 0 (unknown) for fewer than `MIN_GAPS_FOR_MEDIAN` gaps. */
const medianGapOf = (lines: readonly Line[]): number => {
  const gaps: number[] = [];
  for (let index = 0; index < lines.length - 1; index++) gaps.push(lines[index]!.y - lines[index + 1]!.y);
  if (gaps.length < MIN_GAPS_FOR_MEDIAN) return 0;
  const sortedGaps = [...gaps].sort((a, b) => a - b);
  return sortedGaps.length > 0 ? sortedGaps[Math.floor(sortedGaps.length / 2)]! : 0;
};

/**
 * THE BODY INDENT: the most frequent left margin of the segment. It is the reference against which "indented" means
 * something — an indent in absolute points means nothing. Measured on the SEGMENT and not on the document: on a page in
 * columns, it is the column's margin.
 *
 * ⚠️ **WRITTEN LIMIT: a page that is MOSTLY a list elects the list's own margin as the body's**, and then no item is
 * indented against it: its items are published as plain paragraphs. No text is lost.
 *
 * Tried and set aside: leaving MARKED lines out of the vote. It finds those items, but it also elects a continuation
 * indent as the body elsewhere, breaks an ordered list and invents lists on a form: the vote is the wrong place. What is
 * missing is a reading of « the body margin » that a list-heavy page cannot outvote.
 */
const bodyIndentOf = (lines: readonly Line[]): number => {
  const indentCounts = new Map<number, number>();
  for (const line of lines) {
    const indent = quantiseIndent(line.left);
    indentCounts.set(indent, (indentCounts.get(indent) ?? 0) + 1);
  }
  // On a tie the first indent inserted wins.
  return findMode(indentCounts, "first") ?? 0;
};

/** The margins, median gap and body indent of a segment of lines. */
const measureSegment = (lines: readonly Line[], containerRight = 0): SegmentMeasures => {
  // The reference margin is the SEGMENT's: on a page in two bands, `readingSegments` has already separated the columns,
  // so it is the column's margin. Taking it on the block would amount to asking the widest line whether it reaches its
  // own end, which is always true.
  //
  // ⚠️ WRITTEN LIMIT: A SINGLE LINE WIDER THAN THE OTHERS SETS THE MARGIN OF THE WHOLE SEGMENT, and it may be nobody's
  // margin. A wide footer the furniture rules do not recognise can push the margin tens of points past the body text,
  // against a fraction of an em of slack in `isDeliberateBreak`: every line end becomes deliberate, and the text comes
  // out as one-line paragraphs cut mid-sentence.
  //
  // TRIED THEN SET ASIDE: "the margin is the edge that at least TWO lines reach to within 1 pt" (the form of
  // `pdf-bands.ts#columnEdge`). It repairs that case, but it collapses on ragged-right text where no pair of lines shares
  // its right edge, and glues a list item to the next paragraph. The discriminant is not defined, so we do not decide.
  // The real cause is elsewhere: a footer that `layout/page-furniture.ts` does not recognise.
  // A segment set in a wider container (`SegmentReading.containerRight`) is judged against that container's edge.
  const marginRight = Math.max(containerRight, lines.length > 0 ? computeMaximum(lines, (line) => line.right) : 0);
  return { marginRight, medianGap: medianGapOf(lines), bodyIndent: bodyIndentOf(lines) };
};

/** The marker a document gave itself (`layout/induced-markers.ts`), when the fixed list sees none: the line's first
 *  token is one of them. Safety comes from the induction, not from this test, which only reads its conclusion. */
const inducedMarkerOf = (text: string, induced: readonly string[]): Marker | undefined => {
  const found = readLeadingMarkerToken(text);
  return found !== undefined && induced.includes(found.token) ? { kind: "bullet", length: found.length } : undefined;
};

/** What a block brings to the list decision: its indent against the body, its
 *  marker, its left edge, and for a numbered block where its text starts —
 *  read after the marker and on the second line (`findItemTextLeft`). */
const candidateOf = (blockLines: readonly Line[], bodyIndent: number, induced: readonly string[]): ListCandidate => {
  const first = blockLines[0];
  if (first === undefined) return { isIndented: false, marker: undefined };
  const marker = readMarker(first.text) ?? inducedMarkerOf(first.text, induced);
  const afterMarker =
    marker !== undefined &&
    first.lead !== undefined &&
    first.lead.text.trim() === first.text.slice(0, marker.length).trim()
      ? first.lead.nextLeft
      : undefined;
  const textLeft =
    marker?.kind === "ordered" ? findItemTextLeft({ afterMarker, secondLine: blockLines[1]?.left }) : undefined;
  return {
    isIndented: quantiseIndent(first.left) !== bodyIndent,
    marker,
    left: computeMinimum(blockLines, (line) => line.left),
    ...(textLeft !== undefined ? { textLeft } : {}),
    ...readBlockLayout(blockLines),
  };
};

/** The heading level of the gathered paragraph: its SIZE names one, or nothing does. */
const headingOf = (pending: PendingParagraph, policy: HeadingPolicy): HeadingLevel | undefined =>
  pending.size === undefined ? undefined : policy.headingLevelOf?.(pending.size);

/** Emits the paragraph being gathered — as a HEADING when its size names one. */
const flushParagraph = (
  pending: PendingParagraph,
  lines: readonly Line[],
  measures: SegmentMeasures,
  policy: HeadingPolicy,
  blocks: IRBlock[],
  candidates: ListCandidate[],
  /** The markers this document gave itself (`layout/induced-markers.ts`); empty when it has none. No default value
   *  on purpose: a silent default would read a document without its own markers and nothing would say so. */
  induced: readonly string[],
): void => {
  if (pending.runs.length === 0) return;
  const level = headingOf(pending, policy);
  const inlines = inlinesFromRuns(pending.runs);
  candidates.push(candidateOf(lines.slice(pending.first, pending.first + pending.count), measures.bodyIndent, induced));
  const isSmall = level === undefined && policy.isSmallSize?.(lines[pending.first]!.fontSize) === true;
  const block: IRBlock =
    level === undefined
      ? { kind: "paragraph", inlines, ...(isSmall ? { size: "small" as const } : {}) }
      : { kind: "heading", level, inlines };
  blocks.push(block);
  pending.runs = [];
  pending.count = 0;
};

/** Two text runs of one style (emphasis, link, raised call) merge into one piece. */
const isSameStyle = (first: TextRun, second: TextRun): boolean =>
  first.isBold === second.isBold &&
  (first.isItalic === true) === (second.isItalic === true) &&
  first.href === second.href &&
  first.isSuperscript === second.isSuperscript;

/** Whether the junction between two visual lines of a paragraph writes a space.
 *  🔴 A WORD THE PAPER CUT TAKES NO JUNCTION SPACE: « data manage- ment » with the hyphen AND the space leaves neither
 *  « management » nor « manage-ment » findable, and a word must stay findable. The rule is `layout/cut-word.ts`, NARROW
 *  on purpose: a digit after the hyphen keeps its space, because gluing « Total - » to « 12,00 » fabricates a figure the
 *  document never held. */
const junctionWritesSpace = (previous: TextRun | undefined, next: TextRun | undefined, separator: boolean): boolean =>
  separator && previous !== undefined && !isCutAcrossLines(previous.text, next?.text ?? "");

/** A piece copied into the paragraph being gathered, with its marks and nothing undefined. */
const copyOfRun = (run: TextRun): TextRun => ({
  text: run.text,
  isBold: run.isBold,
  ...(run.isItalic === true ? { isItalic: true } : {}),
  ...(run.marker !== undefined ? { marker: run.marker } : {}),
  ...(run.href !== undefined ? { href: run.href } : {}),
  ...(run.isSuperscript === true ? { isSuperscript: true } : {}),
});

/** A WORD THE PAPER CUT: the junction replaces its hyphen by the cut mark, resolved once the whole document is read
 *  (`layout/cut-word.ts#resolveCutHyphens`). */
const markCutJunction = (previous: TextRun | undefined, next: TextRun | undefined, separator: boolean): void => {
  if (separator && previous !== undefined && isCutAcrossLines(previous.text, next?.text ?? ""))
    previous.text = `${previous.text.slice(0, -1)}${CUT_MARK}`;
};

/** Appends a line's runs to the paragraph being gathered. The junction adds its space to the PREVIOUS piece, never to
 *  the next one: put in front of a bold piece it would make an emphasis that starts with a blank. */
const appendRuns = (current: TextRun[], runs: readonly TextRun[], separator: boolean): void => {
  // A MARKER TAKES NO JUNCTION SPACE AND NO NEIGHBOUR: the space becomes a run of its own.
  const previous = current[current.length - 1];
  const writesSpace = junctionWritesSpace(previous, runs[0], separator);
  markCutJunction(previous, runs[0], separator);
  if (writesSpace && previous !== undefined) {
    // A link takes the junction's space only when the next line goes on with the same link (`pdf-links.ts`).
    if (previous.marker === undefined && (previous.href === undefined || previous.href === runs[0]?.href))
      previous.text += " ";
    else current.push({ text: " ", isBold: false });
  }
  for (const run of runs) {
    const last = current[current.length - 1];
    if (last !== undefined && last.marker === undefined && run.marker === undefined && isSameStyle(last, run))
      last.text += run.text;
    else current.push(copyOfRun(run));
  }
};

/** A line break at the end of the paragraph so far: the renderer writes a `\n` as `<br/>`. */
const appendLineBreak = (current: TextRun[]): void => {
  const last = current[current.length - 1];
  if (last !== undefined && last.marker === undefined && last.href === undefined) last.text += "\n";
  else current.push({ text: "\n", isBold: last?.isBold ?? false });
};

/** The line's first ink run is a raised note NUMBER (`pdf-lines.ts#isRaisedCall`, leading digits): the line opens a
 *  note, whatever the line above it looked like — a note that fills its line to the margin would otherwise swallow the
 *  next one. A call INSIDE a line decides nothing. */
const opensWithNoteNumber = (line: Line): boolean => {
  const first = line.runs.find((run) => run.text.trim() !== "");
  return first?.isSuperscript === true && /^\d+$/.test(first.text.trim());
};

/**
 * A COLUMN RUNNING ALONGSIDE A PICTURE IS MEASURED AGAINST ITS OWN LINES: a line is judged against the lines that touch
 * the same picture, with a slack of this many characters. A picture narrows the column it stands beside: those lines stop
 * at the picture, far short of the SEGMENT's margin, so `isDeliberateBreak` would call every one of them deliberate and
 * publish the column as one paragraph per line. The reference for such a line is the right edge of the lines sharing its
 * picture, and nothing else moves. Starting value to calibrate.
 *
 * WHY NOT THE PICTURE'S OWN EDGE: the lines' own edge needs no gutter constant and says what the text actually did.
 * WHY NOT A MARGIN SHARED BY N LINES anywhere on the page: it collapses on ragged-right text where no pair of lines shares
 * an edge (`measureSegment`). Beside a picture the group is given by the geometry, not by a count.
 *
 * WRITTEN LIMIT: this heals only a column that runs beside a picture. A ragged-right column with no picture keeps its
 * staircase.
 */
const SLACK_CHARS_BESIDE_A_PICTURE = 4;

/** `line` stops more than `SLACK_CHARS_BESIDE_A_PICTURE` characters short of `limit`, the right edge of the lines that
 *  share its picture. The character width is the line's OWN mean advance — its width over its character count — so no
 *  font metric is read and the measure follows the size of the text it judges. */
const fallsShortBesideAPicture = (line: Line, limit: number): boolean => {
  const characters = line.text.length;
  if (characters === 0) return false;
  const advance = (line.right - line.left) / characters;
  return advance > 0 && limit - line.right > SLACK_CHARS_BESIDE_A_PICTURE * advance;
};

/** The right edge each line is judged against when it runs beside a picture: the furthest right reached by the lines
 *  sharing that same picture. Read once per segment, so the question costs nothing per line. */
const asideLimitsOf = (
  lines: readonly Line[],
  asidePicture: ((line: Line) => number | undefined) | undefined,
  marginRight: number,
): ((line: Line) => number | undefined) => {
  if (asidePicture === undefined) return () => undefined;
  // A PICTURE THAT STANDS BEYOND THE SEGMENT'S OWN MARGIN NARROWS NOTHING: it belongs to another column of the page,
  // and the lines here already reach their end. Without this the photo of a third column would take over the reading
  // of the first one.
  const narrowingPicture = (line: Line): number | undefined => {
    const picture = asidePicture(line);
    return picture !== undefined && picture < marginRight ? picture : undefined;
  };
  const edges = new Map<number, number>();
  for (const line of lines) {
    const picture = narrowingPicture(line);
    if (picture !== undefined) edges.set(picture, Math.max(edges.get(picture) ?? line.right, line.right));
  }
  return (line) => {
    const picture = narrowingPicture(line);
    return picture === undefined ? undefined : edges.get(picture);
  };
};

/** `line` opens a marker of its OWN at the same left as `previous`, or further left: a sibling item, never the wrap of
 *  `previous`, however full `previous` looked against its picture. `pdf-line-breaks.ts#startsNewItem` cannot see this
 *  one — it asks for an outdent, and these items are flush with each other. Scoped to the picture rule on purpose:
 *  everywhere else `isDeliberateBreak` already separates them. */
const opensASiblingItem = (previous: Line, line: Line): boolean =>
  readMarker(line.text) !== undefined && line.left <= previous.left + SAME_LINE_PT;

/** What the segment lends to the paragraph decision: its other lines, its right margin, and the two readers that
 *  answer a question about a PAIR of lines — the same for every line of the segment. */
interface SegmentContext {
  readonly lines: readonly Line[];
  readonly marginRight: number;
  readonly centredContainerWidth:
    ((line: Line, next: Line, segment: readonly Line[]) => number | undefined) | undefined;
  readonly asideLimitOf: (line: Line) => number | undefined;
  /** Is a size a heading size on this page? For two heading lines of one block (`pdf-heading-blocks.ts`). */
  readonly isHeadingSize: (size: number) => boolean;
  /** The segment's median baseline gap (`medianGapOf`), 0 when unknown: its own line pitch. */
  readonly medianGap: number;
}

/**
 * THE GEOMETRIC HALF of the paragraph decision: `previous` is short, and the question is whether it is short BECAUSE the
 * author ended there.
 *
 * THE LINE ABOVE IS JUDGED ON THE OBSTACLE *IT* HAD. The question asked here is « does `previous` stop short? », so only
 * `previous`'s own geometry can answer it. Were both lines required to share the picture, the pair crossing the
 * picture's BOTTOM edge would fall back on the segment's margin — a width `previous` could never reach, the picture being
 * in the way — and the line would be declared deliberately short and cut.
 */
const breaksOnGeometry = (previous: Line, line: Line, context: SegmentContext): boolean => {
  if (hangsFromMarker(previous, line)) return false;
  if (
    isCentredPair(previous, line) &&
    !continuesCentredLine(previous, line, context.centredContainerWidth?.(previous, line, context.lines))
  )
    return true;
  const asideLimit = context.asideLimitOf(previous);
  return asideLimit === undefined
    ? isDeliberateBreak(previous, line, context.marginRight)
    : fallsShortBesideAPicture(previous, asideLimit) || opensASiblingItem(previous, line);
};

/** Does `line` open a new paragraph after `previous`? A font-size change, a large vertical gap, a new list item, a note
 *  number opening the line, a centred pair or a deliberate break (see the predicates of `pdf-line-breaks.ts`). */
/** How `line` joins the paragraph `previous` belongs to: it opens a new one, it goes on after a space, or — two heading
 *  lines of one block (`pdf-heading-blocks.ts`) — it goes on after a line break. The geometry is asked once, last, as
 *  before: only when nothing else already decided. */
const junctionOf = (
  previous: Line | undefined,
  line: Line,
  context: SegmentContext,
): "paragraph" | "space" | "lineBreak" => {
  if (
    previous === undefined ||
    endsWithPageLeader(previous.text) ||
    line.fontSize !== previous.fontSize ||
    (previous.y - line.y) / line.fontSize > PARAGRAPH_BREAK_GAP_RATIO ||
    isWideForItsPitch(previous, line, context.medianGap) ||
    startsNewItem(previous, line) ||
    line.opensWithDrawnBullet === true ||
    line.opensWithDropCap === true ||
    opensWithNoteNumber(line)
  )
    return "paragraph";
  if (stopsShortAfterMarker(previous, line, context.marginRight)) return "lineBreak";
  if (!breaksOnGeometry(previous, line, context)) return "space";
  // Two heading lines of one block are one heading: the geometry's break is not the author's there, the line is.
  const isHeadingBlock = formsHeadingBlock(previous, line, context.isHeadingSize, PARAGRAPH_BREAK_GAP_RATIO);
  return isHeadingBlock ? "lineBreak" : "paragraph";
};

/** The blocks of one segment of lines: paragraphs and headings, then the consecutive items gathered into lists. */
export const paragraphsFromLines = (
  givenLines: Line[],
  /** The heading level of a font size, or nothing. Absent, the function returns exactly what it returned before
   *  headings were detected. */
  headingLevelOf?: (size: number) => HeadingLevel | undefined,
  /** The width of the container two lines share — see `pdf-line-breaks.ts#createCentredContainerReader`. Absent, every
   *  centred pair splits. */
  centredContainerWidth?: (line: Line, next: Line, segment: readonly Line[]) => number | undefined,
  /** Is a size smaller than the page's body (« Small text »)? Absent, no paragraph is small. */
  isSmallSize?: (size: number) => boolean,
  /** The left edge of the picture this line runs beside, or nothing (`fallsShortBesideAPicture`). Lines returning the
   *  same edge are measured against each other. Absent, the segment's margin decides for every line, as before. */
  asidePicture?: (line: Line) => number | undefined,
  /** Does a small block set beside a bigger one move below it (`pdf-side-blocks.ts`)? Off on a page read in columns or
   *  as a table (the owner, 01/12/2026): there the « bigger » lines are a neighbouring column, not a title. */
  movesSideBlocks = true,
  /** The right edge of the container the segment is set in (`SegmentReading.containerRight`). Absent, the segment's
   *  widest line sets the margin, as before. */
  containerRight?: number,
): IRBlock[] => {
  const lines = movesSideBlocks ? sideBlocksBelowTheirNeighbours(givenLines) : givenLines;
  const measures = measureSegment(lines, containerRight);
  const asideLimitOf = asideLimitsOf(lines, asidePicture, measures.marginRight);
  const policy: HeadingPolicy = { headingLevelOf, isSmallSize };
  const blocks: IRBlock[] = [];
  /** One list candidate per emitted block, in the same order — see `findListRuns`. */
  const candidates: ListCandidate[] = [];
  // The markers this segment gives itself, induced once then read for each block (`layout/induced-markers.ts`). The
  // fixed list of `readMarker` goes first; induction only serves where it sees nothing.
  const induced = induceMarkers(lines.map((line) => ({ text: line.text, left: line.left })));
  const pending: PendingParagraph = { runs: [], size: undefined, first: 0, count: 0 };
  let previous: Line | undefined;
  const segment: SegmentContext = {
    lines,
    marginRight: measures.marginRight,
    centredContainerWidth,
    asideLimitOf,
    isHeadingSize: (size) => headingLevelOf?.(size) !== undefined,
    medianGap: measures.medianGap,
  };

  for (const [index, line] of lines.entries()) {
    const junction = junctionOf(previous, line, segment);
    if (junction === "paragraph") {
      flushParagraph(pending, lines, measures, policy, blocks, candidates, induced);
      Object.assign(pending, { size: line.fontSize, first: index, count: 1 });
      appendRuns(pending.runs, line.runs, false);
    } else {
      pending.count += 1;
      if (junction === "lineBreak") appendLineBreak(pending.runs);
      appendRuns(pending.runs, line.runs, junction === "space");
    }
    previous = line;
  }
  flushParagraph(pending, lines, measures, policy, blocks, candidates, induced);
  return groupLists(blocks, candidates);
};

/**
 * CONSECUTIVE ITEMS BECOME A LIST (`layout/list.ts`).
 *
 * A marker is REMOVED from the item's text only when the list's own marker replaces it: a bullet in a bullet list, a
 * number in an ordered list. Keeping it would print it twice — « •• one ». A reader whose output renders no marker keeps
 * every marker; ours renders them.
 *
 * Every other marker STAYS in the text: a letter or a Roman numeral always (`layout/list.ts#MarkerKind`), and a bullet
 * inside an ordered list or a number inside a bullet list, which the list's own marker would silently replace.
 *
 * A block that is not a paragraph closes any run in progress: a heading in the middle of a list is not part of it.
 *
 * An ORDERED run goes through `collectOrderedPieces`: an unnumbered block is an item's next paragraph or closes the list, and a
 * list whose numbers do not follow exactly is published as paragraphs keeping their written numbers.
 */
const groupLists = (blocks: readonly IRBlock[], candidates: readonly ListCandidate[]): IRBlock[] => {
  const none: ListCandidate = { isIndented: false, marker: undefined };
  const listCandidates = blocks.map((block, index) =>
    block.kind === "paragraph" ? (candidates[index] ?? none) : none,
  );
  const runs = findListRuns(listCandidates);
  const bulletRunList = freeBulletRuns(findBulletRuns(listCandidates), runs);
  if (runs.length === 0 && bulletRunList.length === 0) return [...blocks];
  const sequence = [
    ...runs.map((run) => ({ ...run, tail: undefined as number | undefined, simpleBullet: false })),
    ...bulletRunList.map((run) => ({
      start: run.start,
      end: run.end,
      tail: run.tail,
      isOrdered: false,
      simpleBullet: true,
    })),
  ].sort((a, b) => a.start - b.start);

  const out: IRBlock[] = [];
  let index = 0;
  for (const run of sequence) {
    while (index < run.start) out.push(blocks[index++]!);
    if (run.simpleBullet) {
      out.push(simpleBulletList(blocks, candidates, run));
      index = (run.tail ?? run.end) + 1;
      continue;
    }
    if (run.isOrdered) out.push(...orderedRunBlocks(blocks, candidates, listCandidates, run));
    else out.push(bulletList(blocks, candidates, run.start, run.end));
    index = run.end + 1;
  }
  while (index < blocks.length) out.push(blocks[index++]!);
  return out;
};

/** The block at `index` without its marker, when that marker is of the list's own `kind` (the list's marker replaces
 *  it). */
const withoutMarkerAt = (
  blocks: readonly IRBlock[],
  candidates: readonly ListCandidate[],
  index: number,
  kind: "ordered" | "bullet",
): IRBlock => {
  const block = blocks[index]!;
  const marker = candidates[index]?.marker;
  return marker === undefined || marker.kind !== kind || !("inlines" in block)
    ? block
    : stripMarker(block, marker.length);
};

/** The simple bulleted runs (`layout/list.ts#findBulletRuns`), unless a run above already holds one of their blocks. */
const freeBulletRuns = <R extends { start: number; end: number; tail?: number | undefined }>(
  bulletRunList: readonly R[],
  runs: readonly { start: number; end: number }[],
): R[] => {
  const isTaken = (index: number): boolean => runs.some((run) => index >= run.start && index <= run.end);
  return bulletRunList.filter((run) => {
    for (let index = run.start; index <= (run.tail ?? run.end); index++) if (isTaken(index)) return false;
    return true;
  });
};

/** A bulleted list of one block per item, from `start` to `end`. */
const bulletList = (
  blocks: readonly IRBlock[],
  candidates: readonly ListCandidate[],
  start: number,
  end: number,
): IRBlock => {
  const items: IRBlock[][] = [];
  for (let index = start; index <= end; index++) items.push([withoutMarkerAt(blocks, candidates, index, "bullet")]);
  return { kind: "list", ordered: false, items };
};

/** A simple bulleted run as a list; its tail goes on with the last item's own text, one paragraph (a space between the
 *  two). */
const simpleBulletList = (
  blocks: readonly IRBlock[],
  candidates: readonly ListCandidate[],
  run: { start: number; end: number; tail: number | undefined },
): IRBlock => {
  const list = bulletList(blocks, candidates, run.start, run.end);
  if (list.kind !== "list") return list;
  const { items } = list;
  const tail = run.tail === undefined ? undefined : blocks[run.tail];
  const last = items[items.length - 1]![0]!;
  if (tail !== undefined && "inlines" in tail && "inlines" in last) {
    const joined = last.inlines.map((inline) => ({ ...inline }));
    const end = joined[joined.length - 1];
    if (end?.image === undefined && end !== undefined) end.text += " ";
    else joined.push({ text: " " });
    items[items.length - 1] = [{ ...last, inlines: [...joined, ...tail.inlines] }];
  }
  return list;
};

/** An ordered run as its pieces: lists, and the paragraphs a broken numbering leaves with their written numbers. */
const orderedRunBlocks = (
  blocks: readonly IRBlock[],
  candidates: readonly ListCandidate[],
  listCandidates: readonly ListCandidate[],
  run: { start: number; end: number },
): IRBlock[] =>
  collectOrderedPieces(listCandidates, run.start, run.end).map((piece): IRBlock =>
    piece.kind === "paragraph"
      ? blocks[piece.index]!
      : {
          kind: "list",
          ordered: true,
          items: piece.items.map(([opener, ...rest]) => [
            withoutMarkerAt(blocks, candidates, opener!, "ordered"),
            ...rest.map((index) => blocks[index]!),
          ]),
          ...(piece.first !== 1 ? { start: piece.first } : {}),
        },
  );

/** Removes the first `length` characters of a block's text — the marker. A piece that is emptied disappears; the
 *  others, and a badge's image, do not move. */
const stripMarker = <T extends Extract<IRBlock, { inlines: Inline[] }>>(block: T, length: number): T => {
  let remaining = length;
  const inlines: Inline[] = [];
  for (const inline of block.inlines) {
    if (remaining <= 0 || inline.image !== undefined) {
      inlines.push(inline);
      continue;
    }
    const removed = Math.min(remaining, inline.text.length);
    remaining -= removed;
    const text = inline.text.slice(removed);
    if (text.length > 0) inlines.push({ ...inline, text });
  }
  return { ...block, inlines };
};

/** What a page flow reads a segment of lines with. */
export interface SegmentReading {
  isBold: (item: PositionedItem) => boolean;
  wordWidthAt: (y: number, left?: number) => number;
  markerBefore: ((item: PositionedItem) => ImageRef | undefined) | undefined;
  headingLevelOf: ((size: number) => HeadingLevel | undefined) | undefined;
  /** Smaller than the page's body (`pdf-document-scale.ts#scaleOfPage`): « Small text ». Absent, no paragraph is small. */
  isSmallSize?: ((size: number) => boolean) | undefined;
  centredContainer: ((line: Line, next: Line, segment: readonly Line[]) => number | undefined) | undefined;
  /** The picture a line runs beside (`asidePictureReader`). Absent, the segment's margin decides for every line. */
  asidePicture?: ((line: Line) => number | undefined) | undefined;
  /** False on a page read in columns or as a table: no small block moves below its neighbours there. Absent, true. */
  movesSideBlocks?: boolean | undefined;
  /** A painted bullet stands before the line (`pdf-drawn-bullets.ts`). Absent, no line has one. */
  drawnBulletBefore?: ((line: Line) => boolean) | undefined;
  /** The right edge of the container the segment is set in, when it reaches further than the segment's own lines: a
   *  section of a page read on its grid is set in the page's text, not in its widest line (trial of 09/12/2026,
   *  `pdf-grid-page.ts`). Absent, the segment's widest line sets the margin. */
  containerRight?: number | undefined;
}

/** THE PICTURE A LINE RUNS BESIDE, identified by its left edge: one whose box holds the line's baseline and which
 *  starts to the right of where the line stops. The lines it answers for are measured against each other
 *  (`fallsShortBesideAPicture`). */
export const asidePictureReader =
  (pictures: readonly ImageCandidate[]) =>
  (line: Line): number | undefined =>
    pictures.find((picture) => line.y <= picture.top && line.y >= picture.bottom && picture.xMin >= line.right)?.xMin;

/** The lines a painted bullet opens, marked so (`Line.opensWithDrawnBullet`); the others as they are. */
const withDrawnBullets = (lines: Line[], { drawnBulletBefore: opens }: SegmentReading): Line[] =>
  opens === undefined ? lines : lines.map((line) => (opens(line) ? { ...line, opensWithDrawnBullet: true } : line));

/** The blocks of one segment of grouped items. `classe` false gives no headings and no small text: the content of a
 *  block set beside another. */
export const paragraphsFromSegment = (
  segment: readonly PositionedItem[][],
  reading: SegmentReading,
  shouldClassifyTextSizes = true,
): IRBlock[] =>
  paragraphsFromLines(
    withDrawnBullets(linesFromGroups(segment, reading.isBold, reading.wordWidthAt, reading.markerBefore), reading),
    shouldClassifyTextSizes ? reading.headingLevelOf : undefined,
    reading.centredContainer,
    shouldClassifyTextSizes ? reading.isSmallSize : undefined,
    reading.asidePicture,
    reading.movesSideBlocks ?? true,
    reading.containerRight,
  );
