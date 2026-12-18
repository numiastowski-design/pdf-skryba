/** Where one paragraph ends and the next begins, which of them is a heading, and which consecutive ones form a list.
 *  Assembles the lists here (`groupLists`, `stripMarker`, `candidateOf`) from the run detection of `lists/list.ts`.
 *  NOT here: the predicates that separate two lines (`paragraphs/pdf-line-breaks.ts`), nor the heading scale itself
 *  (`headings/heading-sizes.ts`, `extractor/pdf-document-scale.ts`). */

/**
 * PDF has no paragraph markers in its content stream: "where does one paragraph end and the next begin" has to be
 * inferred from layout (a tagged PDF's structure tree is read for the order only, `reading/pdf-reading-order.ts`). Two signals:
 *  1. A **font-size change** from the previous line always starts a new paragraph: headings and body text differ in
 *     size, and a caption or footer in a smaller size after body text does too.
 *  2. Within the SAME font size, a vertical gap large relative to that size also starts a new paragraph (catches
 *     same-style paragraph breaks a font-size change alone would not). The line-wrap gap of continuing text is about
 *     1.45 to 1.8 times the font size depending on the paragraph's own line spacing; `PARAGRAPH_BREAK_GAP_RATIO` sits
 *     above the highest of those with room to spare.
 *
 * A heading IS promoted from SIZE ALONE (document and page scales, `extractor/pdf-document-scale.ts`): text sizes
 * decide, faithful to the proportions of the page, even if that invents headings.
 *
 * Written limit (17/12/2026, 282-dsfa p5): a bold line of body size followed, 1.22 em lower, by an italic line of the
 * same size (« 5.1 Bereitstellung … [exemplarisch] » / « Verantwortlich: [Abteilung], [Abteilung] ») is one paragraph:
 * neither signal separates them, and a weight change alone also falls inside a bold lead-in that wraps. No word lost.
 */

import { formsHeadingBlock, type HeadingLevel, type HeadingLevelReader } from "../headings";
import { sideBlocksBelowTheirNeighbours } from "./pdf-side-blocks";
import { computeMaximum, computeMinimum } from "../util";
import type { ImageRef, Inline, InlineMark, IRBlock } from "doc-ir";
import { isAddressCutAcrossLines, isCutAcrossLines, joinsWithoutSpace, markCutWord } from "../cut-words";
import { findMode } from "../util";
import { induceMarkers, opensOnTabbedBullet, outdentsUnderTabbedItem, readLeadingMarkerToken } from "../lists";
import {
  readBlockLayout,
  findBulletRuns,
  findItemTextLeft,
  findListRuns,
  findTypedMarkerRuns,
  readMarker,
  readTypedLead,
  collectOrderedPieces,
  quantiseIndent,
  type ListCandidate,
  type Marker,
} from "../lists";
import { linesFromGroups } from "../lines";
import type { Line, PositionedItem, TextRun } from "../model";
import { asideLimitsOf } from "./pdf-aside-limits";
import { breaksOnGeometry, type SegmentContext } from "./geometric-break";
import { linePitchAround } from "./line-pitch";
import { alignmentReader, type BlockAlignment, type HorizontalSpan } from "./alignment";
import { nestContentsByDepth } from "./contents-depth";
import { simpleBulletList, stripMarker } from "./bullet-run-blocks";
import {
  changesSize,
  endsWithPageLeader,
  endsWithShortPageLeader,
  isWideForItsPitch,
  opensWithNoteNumber,
  startsNewItem,
  stopsShortAfterMarker,
} from "./pdf-line-breaks";

/** Signal 2 of the module doc: a same-size gap wider than this many font sizes opens a paragraph. Starting value to
 *  calibrate. The table cells ask the same question with their own copy (`tables/render/rules.ts`). */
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
  readonly headingLevelOf: HeadingLevelReader | undefined;
  /** Smaller than the body of the page (`headings/page-scale.ts#scaleOfPage`): the paragraph comes out as « Small text ». */
  readonly isSmallSize: ((size: number) => boolean) | undefined;
  /** The alignment of a block among the lines of its segment (`./alignment.ts`); absent, no block is aligned. */
  readonly alignOf: ((lines: readonly Line[]) => BlockAlignment | undefined) | undefined;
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
  // `reading/pdf-bands.ts#columnEdge`). It repairs that case, but it collapses on ragged-right text where no pair of lines shares
  // its right edge, and glues a list item to the next paragraph. The discriminant is not defined, so we do not decide.
  // The real cause is elsewhere: a footer that `furniture/page-furniture.ts` does not recognise.
  // A margin set PAST the document's body text area, by a caption beside the text for one, is a family's
  // (`./break-families/margin-past-the-text-area.ts`, 15/12/2026): the lines inside the area are measured against its edge.
  // A segment set in a wider container (`SegmentReading.containerRight`) is judged against that container's edge.
  const marginRight = Math.max(containerRight, lines.length > 0 ? computeMaximum(lines, (line) => line.right) : 0);
  return { marginRight, medianGap: medianGapOf(lines), bodyIndent: bodyIndentOf(lines) };
};

/** The marker a document gave itself (`lists/induced-markers.ts`), when the fixed list sees none: the line's first
 *  token is one of them. Safety comes from the induction, not from this test, which only reads its conclusion. */
const inducedMarkerOf = (text: string, induced: readonly string[]): Marker | undefined => {
  const found = readLeadingMarkerToken(text);
  return found !== undefined && induced.includes(found.token) ? { kind: "bullet", length: found.length } : undefined;
};

/** Every line of the block is a running header or footer. */
const isRunningBlock = (lines: readonly Line[]): boolean => lines.every((line) => line.isFurniture === true);

/** What a block brings to the list decision: its indent against the body, its
 *  marker, its left edge, and for a numbered block where its text starts —
 *  read after the marker and on the second line (`findItemTextLeft`). */
const candidateOf = (blockLines: readonly Line[], bodyIndent: number, induced: readonly string[]): ListCandidate => {
  const first = blockLines[0];
  // A running header or footer is never an item: at the page's margin, it reads « indented » against a page that is
  // mostly a list (16-assistant-virtuel p10), and its block closes the run (16/12/2026).
  if (first === undefined || isRunningBlock(blockLines)) return { isIndented: false, marker: undefined };
  const marker = readMarker(first.text) ?? inducedMarkerOf(first.text, induced);
  const afterMarker =
    marker !== undefined &&
    first.lead !== undefined &&
    first.lead.text.trim() === first.text.slice(0, marker.length).trim()
      ? first.lead.nextLeft
      : undefined;
  const textLeft =
    marker?.kind === "ordered" ? findItemTextLeft({ afterMarker, secondLine: blockLines[1]?.left }) : undefined;
  const typed = readTypedLead(blockLines, endsWithPageLeader);
  // A contents entry is never an item of an indented run (17/12/2026, 08-ontario p2: « 1. Introduction … 3 » to « 3. »
  // published as an ordered list, « 4. » as a paragraph): the simple run already refuses it (`readBlockLayout`).
  const isContentsEntry = blockLines.some((line) => endsWithPageLeader(line.text));
  return {
    isIndented: !isContentsEntry && quantiseIndent(first.left) !== bodyIndent,
    marker,
    left: computeMinimum(blockLines, (line) => line.left),
    ...(textLeft !== undefined ? { textLeft } : {}),
    ...(typed !== undefined ? { typed } : {}),
    ...readBlockLayout(blockLines, endsWithPageLeader),
  };
};

/** The heading level of the gathered paragraph: its SIZE names one, or nothing does. A running header or footer is asked
 *  as one (`headings/page-scale.ts#PageScale`). */
const headingOf = (size: number | undefined, isRunning: boolean, policy: HeadingPolicy): HeadingLevel | undefined =>
  size === undefined ? undefined : policy.headingLevelOf?.(size, isRunning);

/** Emits the paragraph being gathered — as a HEADING when its size names one. */
const flushParagraph = (
  pending: PendingParagraph,
  lines: readonly Line[],
  measures: SegmentMeasures,
  policy: HeadingPolicy,
  blocks: IRBlock[],
  candidates: ListCandidate[],
  /** The markers this document gave itself (`lists/induced-markers.ts`); empty when it has none. No default value
   *  on purpose: a silent default would read a document without its own markers and nothing would say so. */
  induced: readonly string[],
): void => {
  if (pending.runs.length === 0) return;
  const inlines = inlinesFromRuns(pending.runs);
  const blockLines = lines.slice(pending.first, pending.first + pending.count);
  const level = headingOf(pending.size, isRunningBlock(blockLines), policy);
  const candidate = candidateOf(blockLines, measures.bodyIndent, induced);
  candidates.push(candidate);
  // A block opening with a marker is not measured; the other blocks of a list are stripped (`./alignment-scope.ts`).
  const align = candidate.marker === undefined ? policy.alignOf?.(blockLines) : undefined;
  const isSmall = level === undefined && policy.isSmallSize?.(lines[pending.first]!.fontSize) === true;
  const block: IRBlock =
    level === undefined
      ? { kind: "paragraph", inlines, ...(isSmall ? { size: "small" as const } : {}) }
      : { kind: "heading", level, inlines };
  blocks.push(align === undefined ? block : { ...block, align });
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
 *  « management » nor « manage-ment » findable, and a word must stay findable. The rule is `cut-words/cut-word.ts`, NARROW
 *  on purpose: a digit after the hyphen keeps its space, because gluing « Total - » to « 12,00 » fabricates a figure the
 *  document never held. A date or a range cut at its own hyphen (a digit on both sides) takes none either. */
const junctionWritesSpace = (previous: TextRun | undefined, next: TextRun | undefined, separator: boolean): boolean =>
  separator && previous !== undefined && !joinsWithoutSpace(previous.text, next?.text ?? "");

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
 *  (`cut-words/cut-word.ts#resolveCutHyphens`). */
const markCutJunction = (previous: TextRun | undefined, next: TextRun | undefined, separator: boolean): void => {
  if (separator && previous !== undefined && isCutAcrossLines(previous.text, next?.text ?? ""))
    previous.text = markCutWord(previous.text);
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

/** Does `line` open a new paragraph after `previous`? A font-size change, a large vertical gap, a new list item, a note
 *  number opening the line, a centred pair or a deliberate break (see the predicates of `pdf-line-breaks.ts`). */
/** How `line` joins the paragraph `previous` belongs to: it opens a new one, it goes on after a space, or — two heading
 *  lines of one block (`headings/pdf-heading-blocks.ts`) — it goes on after a line break. The geometry is asked once, last, as
 *  before: only when nothing else already decided. */
const junctionOf = (
  previous: Line | undefined,
  line: Line,
  context: SegmentContext,
  /** `line`'s place in the segment. */
  index: number,
): "paragraph" | "space" | "lineBreak" => {
  if (
    previous === undefined ||
    endsWithPageLeader(previous.text) ||
    // A leader Word shortened to two or three dots (`endsWithShortPageLeader`, the looser reading) ends an entry when
    // the next line is a full contents line: two readings agree (10-lpc p3, « … (TUPE) ... 19 » glued « SECTION 5 »).
    (endsWithShortPageLeader(previous.text) && endsWithPageLeader(line.text)) ||
    changesSize(previous, line) ||
    (previous.y - line.y) / line.fontSize > PARAGRAPH_BREAK_GAP_RATIO ||
    isWideForItsPitch(previous, line, context.pitchAround(index)) ||
    startsNewItem(previous, line) ||
    line.opensWithDrawnBullet === true ||
    // A bullet of its own set a tab from its text opens an item, wherever it stands (02-jvmalin p15: the first « • »
    // glued to « … peut impacter : »; 19-pmogo p9, 25-13-nsi p1: two « o » / « − » items glued), 16/12/2026.
    opensOnTabbedBullet(line) ||
    outdentsUnderTabbedItem(previous, line) ||
    line.opensWithDropCap === true ||
    opensWithNoteNumber(line)
  )
    return "paragraph";
  if (stopsShortAfterMarker(previous, line, context.marginRight, context.pitchAround(index))) return "lineBreak";
  if (!breaksOnGeometry(previous, line, context, index)) return "space";
  // Two heading lines of one block are one heading: the geometry's break is not the author's there, the line is.
  const isHeadingBlock = formsHeadingBlock(previous, line, context.isHeadingSize, PARAGRAPH_BREAK_GAP_RATIO);
  return isHeadingBlock ? "lineBreak" : "paragraph";
};

/** The blocks of one segment of lines: paragraphs and headings, then the consecutive items gathered into lists. */
export const paragraphsFromLines = (
  givenLines: Line[],
  /** The heading level of a font size, or nothing. Absent, the function returns exactly what it returned before
   *  headings were detected. */
  headingLevelOf?: HeadingLevelReader,
  /** The width of the container two lines share — see `pdf-line-breaks.ts#createCentredContainerReader`. Absent, every
   *  centred pair splits. */
  centredContainerWidth?: (line: Line, next: Line, segment: readonly Line[]) => number | undefined,
  /** Is a size smaller than the page's body (« Small text »)? Absent, no paragraph is small. */
  isSmallSize?: (size: number) => boolean,
  /** The left edge of the picture this line runs beside, or nothing (`fallsShortBesideAPicture`). Lines returning the
   *  same edge are measured against each other. Absent, the segment's margin decides for every line, as before. */
  asidePicture?: (line: Line) => number | undefined,
  /** Does a small block set beside a bigger one move below it (`./pdf-side-blocks.ts`)? Off on a page read in columns or
   *  as a table (the owner, 01/12/2026): there the « bigger » lines are a neighbouring column, not a title. */
  movesSideBlocks = true,
  /** The right edge of the container the segment is set in (`SegmentReading.containerRight`). Absent, the segment's
   *  widest line sets the margin, as before. */
  containerRight?: number,
  /** The container a block's alignment is measured in (`./alignment-container.ts`). Absent, no block is aligned. */
  alignmentContainer?: (lines: readonly Line[]) => HorizontalSpan | undefined,
  /** The right edge of the document's body text area (`./body-text-area.ts`). Absent, no break family reads it. */
  bodyTextRight?: number,
  /** Receives each marker a list removes that a letter check counts (`SegmentReading.recordRemoval`). */
  recordRemoval?: (text: string) => void,
): IRBlock[] => {
  const lines = movesSideBlocks ? sideBlocksBelowTheirNeighbours(givenLines) : givenLines;
  const measures = measureSegment(lines, containerRight);
  const asideLimitOf = asideLimitsOf(lines, asidePicture, measures.marginRight);
  const policy: HeadingPolicy = { headingLevelOf, isSmallSize, alignOf: alignmentReader(lines, alignmentContainer) };
  const blocks: IRBlock[] = [];
  /** One list candidate per emitted block, in the same order — see `findListRuns`. */
  const candidates: ListCandidate[] = [];
  // The markers this segment gives itself, induced once then read for each block (`lists/induced-markers.ts`). The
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
    pitchAround: (index) => linePitchAround(lines, index, measures.medianGap),
    bodyTextRight,
  };

  for (const [index, line] of lines.entries()) {
    const junction = junctionOf(previous, line, segment, index);
    if (junction === "paragraph") {
      flushParagraph(pending, lines, measures, policy, blocks, candidates, induced);
      Object.assign(pending, { size: line.fontSize, first: index, count: 1 });
      appendRuns(pending.runs, line.runs, false);
    } else {
      pending.count += 1;
      if (junction === "lineBreak") appendLineBreak(pending.runs);
      // An address the layout broke takes no junction space (`cut-words/cut-address.ts`).
      const isAddressCut =
        junction === "space" && previous !== undefined && isAddressCutAcrossLines(previous, line, measures.marginRight);
      appendRuns(pending.runs, line.runs, junction === "space" && !isAddressCut);
    }
    previous = line;
  }
  flushParagraph(pending, lines, measures, policy, blocks, candidates, induced);
  const stepped = nestContentsByDepth(blocks, candidates);
  return groupLists(stepped.blocks, stepped.candidates, recordRemoval);
};

/**
 * CONSECUTIVE ITEMS BECOME A LIST (`lists/list.ts`).
 *
 * A marker is REMOVED from the item's text only when the list's own marker replaces it: a bullet in a bullet list, a
 * number in an ordered list. Keeping it would print it twice — « •• one ». A reader whose output renders no marker keeps
 * every marker; ours renders them.
 *
 * Every other marker STAYS in the text: a letter or a Roman numeral always (`lists/list.ts#MarkerKind`), and a bullet
 * inside an ordered list or a number inside a bullet list, which the list's own marker would silently replace.
 *
 * A block that is not a paragraph closes any run in progress: a heading in the middle of a list is not part of it.
 *
 * An ORDERED run goes through `collectOrderedPieces`: an unnumbered block is an item's next paragraph or closes the list, and a
 * list whose numbers do not follow exactly is published as paragraphs keeping their written numbers.
 * An ordered simple run (`lists/bullet-runs.ts#findBulletRuns`, lone numbers with a hanging indent) takes the same path,
 * the blocks that go on with an item included: they sit at the item's text, so they are that item's next paragraphs.
 * A bulleted simple run is built by `./bullet-run-blocks.ts`.
 */
const groupLists = (
  blocks: readonly IRBlock[],
  candidates: readonly ListCandidate[],
  recordRemoval?: (text: string) => void,
): IRBlock[] => {
  const none: ListCandidate = { isIndented: false, marker: undefined };
  const listCandidates = blocks.map((block, index) =>
    block.kind === "paragraph" ? (candidates[index] ?? none) : none,
  );
  const runs = findListRuns(listCandidates);
  const bulletRunList = freeBulletRuns(findBulletRuns(listCandidates), runs);
  // A typed marker run (`lists/typed-marker-run.ts`) only where no other run holds one of its blocks.
  const isHeld = (index: number): boolean =>
    [...runs, ...bulletRunList].some((run) => index >= run.start && index <= run.end);
  const typedRuns = findTypedMarkerRuns(listCandidates).filter((run) => {
    for (let index = run.start; index <= run.end; index++) if (isHeld(index)) return false;
    return true;
  });
  if (runs.length === 0 && bulletRunList.length === 0 && typedRuns.length === 0) return [...blocks];
  const sequence = [
    ...runs.map((run) => ({ ...run, simple: undefined })),
    ...typedRuns.map((run) => ({ ...run, simple: undefined })),
    ...bulletRunList.map((run) => ({ ...run, simple: run.isOrdered ? undefined : run })),
  ].sort((a, b) => a.start - b.start);

  const out: IRBlock[] = [];
  let index = 0;
  for (const run of sequence) {
    while (index < run.start) out.push(blocks[index++]!);
    if (run.simple !== undefined) out.push(simpleBulletList(blocks, candidates, run.simple, recordRemoval));
    else if (run.isOrdered) out.push(...orderedRunBlocks(blocks, candidates, listCandidates, run));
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

/** The simple bulleted runs (`lists/bullet-runs.ts#findBulletRuns`), unless a run above already holds one of their
 *  blocks. When the run above holds only blocks that go on with the LAST item, the run keeps its items and loses those
 *  blocks (23-inca p10, 16/12/2026: an indented « NB : » under the last « ▪ » item, read with the « d. » after it as a
 *  run of letters, threw both « ▪ » items back to paragraphs). */
const freeBulletRuns = <R extends { start: number; end: number; items: number[][] }>(
  bulletRunList: readonly R[],
  runs: readonly { start: number; end: number }[],
): R[] => {
  const isTaken = (index: number): boolean => runs.some((run) => index >= run.start && index <= run.end);
  return bulletRunList.flatMap((run) => {
    let taken: number | undefined;
    for (let index = run.start; index <= run.end && taken === undefined; index++) if (isTaken(index)) taken = index;
    if (taken === undefined) return [run];
    const last = run.items[run.items.length - 1]!;
    if (taken <= last[0]!) return [];
    const cut = taken;
    return [{ ...run, end: cut - 1, items: [...run.items.slice(0, -1), last.filter((index) => index < cut)] }];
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

/** What a page flow reads a segment of lines with. */
export interface SegmentReading {
  isBold: (item: PositionedItem) => boolean;
  wordWidthAt: (y: number, left?: number, unit?: "group") => number;
  markerBefore: ((item: PositionedItem) => ImageRef | undefined) | undefined;
  headingLevelOf: HeadingLevelReader | undefined;
  /** Smaller than the page's body (`headings/page-scale.ts#scaleOfPage`): « Small text ». Absent, no paragraph is small. */
  isSmallSize?: ((size: number) => boolean) | undefined;
  centredContainer: ((line: Line, next: Line, segment: readonly Line[]) => number | undefined) | undefined;
  /** The picture a line runs beside (`asidePictureReader`). Absent, the segment's margin decides for every line. */
  asidePicture?: ((line: Line) => number | undefined) | undefined;
  /** False on a page read in columns or as a table: no small block moves below its neighbours there. Absent, true. */
  movesSideBlocks?: boolean | undefined;
  /** A painted bullet stands before the line (`lists/pdf-drawn-bullets.ts`). Absent, no line has one. */
  drawnBulletBefore?: ((line: Line) => boolean) | undefined;
  /** The right edge of the container the segment is set in, when it reaches further than the segment's own lines: a
   *  section of a page read on its grid is set in the page's text, not in its widest line (trial of 09/12/2026,
   *  `grid-page/pdf-grid-page.ts`). Absent, the segment's widest line sets the margin. */
  containerRight?: number | undefined;
  /** The container a block's alignment is measured in (`./alignment-container.ts`). Absent, no block is aligned. */
  alignmentContainer?: ((lines: readonly Line[]) => HorizontalSpan | undefined) | undefined;
  /** The right edge of the document's body text area (`./body-text-area.ts`). Absent, no break family reads it. */
  bodyTextRight?: number | undefined;
  /** Receives each marker a list removes that a letter check counts (an « o » item), for the page's deliberate removals.
   *  Called as the segment is read: a caller that may throw the blocks away keeps the record apart. */
  recordRemoval?: ((text: string) => void) | undefined;
  /** Every line is a paragraph of its own: a block of short lines set beside another (two addresses, two contacts; the
   *  owner, 17/12/2026: « one line per line »), as the caller judges it. Absent, the lines join as the rules say. */
  keepsLines?: boolean | undefined;
}

/** The lines a painted bullet opens, marked so (`Line.opensWithDrawnBullet`); the others as they are. */
const withDrawnBullets = (lines: Line[], { drawnBulletBefore: opens }: SegmentReading): Line[] =>
  opens === undefined ? lines : lines.map((line) => (opens(line) ? { ...line, opensWithDrawnBullet: true } : line));

/** The blocks of one segment of grouped items. `classe` false gives no headings and no small text: the content of a
 *  block set beside another. */
export const paragraphsFromSegment = (
  segment: readonly PositionedItem[][],
  reading: SegmentReading,
  shouldClassifyTextSizes = true,
): IRBlock[] => {
  const lines = withDrawnBullets(
    linesFromGroups(segment, reading.isBold, reading.wordWidthAt, reading.markerBefore),
    reading,
  );
  // A block set beside another keeps no alignment, as it takes no heading.
  const alignmentContainer = shouldClassifyTextSizes ? reading.alignmentContainer : undefined;
  const read = (group: Line[], container: typeof alignmentContainer): IRBlock[] =>
    paragraphsFromLines(
      group,
      shouldClassifyTextSizes ? reading.headingLevelOf : undefined,
      reading.centredContainer,
      shouldClassifyTextSizes ? reading.isSmallSize : undefined,
      reading.asidePicture,
      reading.movesSideBlocks ?? true,
      reading.containerRight,
      container,
      reading.bodyTextRight,
      reading.recordRemoval,
    );
  if (reading.keepsLines !== true) return read(lines, alignmentContainer);
  // One paragraph per line: each takes the alignment of the BLOCK its lines make, never its own. A line measured alone
  // is always « all its lines agree » (47-GrandSoissons p23, 17/12/2026: three lines of a left-set address, read
  // centred one by one in a wide column).
  const align = alignmentReader(lines, alignmentContainer)?.(lines);
  return lines.flatMap((line) =>
    read([line], undefined).map((block) =>
      align !== undefined && (block.kind === "paragraph" || block.kind === "heading") ? { ...block, align } : block,
    ),
  );
};
