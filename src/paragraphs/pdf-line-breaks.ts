/** Whether the break between two lines is DELIBERATE — the question a vertical gap cannot answer, decided on the width
 *  of the next first word, on centring, and on markers.
 *  NOT here: the assembly of the lines it separates (`paragraphs/pdf-paragraphs.ts`), nor the glyph advances it measures
 *  on (`extractor/glyph-positions.ts`). */

import type { GlyphFragment } from "../extractor/glyph-positions";
import { endsSentence } from "../sentences";
import { measureFirstWordWidth } from "../layout";
import { measureFirstGroupWidth } from "./no-break-group";
import { itemsBetween } from "../util";
import { readMarker, standsBetweenTabbedBulletAndText } from "../lists";
import type { Line } from "../model";
import { SAME_LINE_PT } from "./rules";

/**
 * The exact width of a line's first word: the sum of its glyph advances, up to the first space.
 * Tried then dropped: estimating it pro rata of the characters, which failed on short words.
 *
 * Asked once per line: the page's glyphs are sorted ONCE by ordinate and each call reads a window of them (global review
 * of 11/12/2026: filtering and sorting every glyph per line cost 5.8 s on a 520-row page of 88 400 glyphs). The window
 * is one point wider than the line on each side and the exact test is applied inside it, so rounding at its edges
 * keeps no glyph out; ties of abscissa keep the page's order, as before. A glyph at no finite ordinate was never on a
 * line and is left out of the window.
 */
export const createFirstWordWidthReader = (glyphs: readonly GlyphFragment[]) => {
  const byY = glyphs
    .map((glyph, order) => ({ glyph, order }))
    .filter(({ glyph }) => Number.isFinite(glyph.y))
    .sort((a, b) => a.glyph.y - b.glyph.y);
  const yOf = (entry: { glyph: GlyphFragment }): number => entry.glyph.y;
  /** `left`: the line's own left edge. On a page of several columns, the glyphs at an ordinate belong to every column
   *  that has a line there; without it the word measured would be the LEFTMOST column's, and the spare room judged on
   *  the wrong word. `unit` "group": the line's first no-break group (`./no-break-group.ts`), not its first word. */
  return (y: number, left?: number, unit?: "group"): number => {
    const sameLine = itemsBetween(byY, y - SAME_LINE_PT - 1, y + SAME_LINE_PT + 1, yOf)
      .filter(
        ({ glyph }) => Math.abs(glyph.y - y) <= SAME_LINE_PT && (left === undefined || glyph.x >= left - SAME_LINE_PT),
      )
      .sort((a, b) => a.glyph.x - b.glyph.x || a.order - b.order)
      .map(({ glyph }) => glyph);
    // A glyph flagged `isSpace` (code 32) can carry a non-blank text; it still ends the word.
    const read = sameLine.map((glyph) => (glyph.isSpace ? { ...glyph, text: " " } : glyph));
    return unit === "group" ? measureFirstGroupWidth(read) : measureFirstWordWidth(read);
  };
};

/**
 * Is this line break forced or deliberate: would the next word have fitted.
 *
 * A vertical-gap threshold cannot answer: lines of different nature sit at the same size, less than two body sizes
 * apart. The typographer's question does: did the first word of the next line fit in the room left? No, the break is
 * forced and the text continues; yes, it is deliberate.
 * Chosen bias: no wrong split, some joins remain (a last line that happens to end near the margin stays joined).
 * Accepted limit (14/12/2026): a quote whose last line reaches the margin joins the attribution under it
 * (`06-sshrcs` p34, « …files. (…)” Committee member survey respondent »): the next word did not fit, so geometry joins.
 *
 * Without glyphs, abstain: a word width of zero means "unknown", never "everything fits"; otherwise every line of a
 * page whose operators could not be read would become a paragraph.
 *
 * THE WORD MUST FIT WITH SPARE ROOM. "Fit" as room ≥ word forgets the space before the word and the overshoot of the
 * widest line that sets `marginRight` (justified text, a hanging punctuation mark), and splits real sentences in the
 * middle. Measured as e = (room − word) / body size over the pairs this rule decides: mid-sentence splits reach
 * 0.42 em, paragraph ends start at 0.47 em. `DELIBERATE_BREAK_SPARE_EM` sits in that gap. Starting value to calibrate.
 * A thin gap is accepted because a later check on the rendered text is the safety net for what geometry misses on
 * either side.
 * Tried and set aside: the margin of the same-size lines only (splits real headers wrongly); the margin of the local
 * column (removes few of the mid-sentence cuts).
 * A few false splits sit ABOVE the spare and no threshold separates them from real ends: geometry cannot decide them.
 * A file that draws one sentence per line without composing joins some of its real ends: it says nothing of a real
 * layout engine (19-Annexes-Titre-Repete p1-p3, one layout read 4, 1 and 1 + 3 paragraphs as each page's longest line
 * sets its margin, 17/12/2026).
 * Written limit (17/12/2026): the rule assumes text set against a RIGHT margin it could reach. A right-aligned block
 * (10-lpc p2, « Low Pay Commission » / « Contact: … » / « Email Address: … », each line ending at 517 pt) has its room on
 * the left, and its lines join; telling it from a justified paragraph's indented first line needs more than one pair.
 */
const DELIBERATE_BREAK_SPARE_EM = 0.45;

/** Whether the break after `line` is deliberate: the first word of `next` — its first no-break group when the sentence
 *  goes on (`nextUnitWidth`) — would have fitted, with spare room, before `marginRight`. */
export const isDeliberateBreak = (line: Line, next: Line, marginRight: number): boolean =>
  next.firstWordWidth > 0 &&
  marginRight - line.right - nextUnitWidth(line, next, marginRight) >= DELIBERATE_BREAK_SPARE_EM * line.fontSize;

/**
 * THE UNIT A LINE END CANNOT SPLIT (16/12/2026): a word processor keeps a number and its word, a date, or a quoted word
 * and its guillemets together with a no-break space its PDF draws as an ordinary one (`./no-break-group.ts`). Asked of
 * the number alone, « would it have fitted? » said yes and cut 35 sentences of the review of 15 documents
 * (14-policing-fr p35, 11-pmogo p7, 16-exact p4: each cut before a number that opens its line).
 * Two readings must agree before the group is asked: the TEXT goes on (no sentence end above, no list marker below) and the
 * GEOMETRY does (the line starts at the left of the line above, or further left: a first-line indent; and the line above
 * FILLS at least `GROUP_LINE_FILL` of its width up to the margin). A paragraph that opens on a number after a sentence
 * end, and a numbered item, keep the first word's question.
 * The fill: a line wraps short only when the unit after it is as wide as the room left, and a no-break group is a few
 * words; a line that stops before half its width is a deliberate break (an address, 47-GrandSoissons p23: « CS 10029 »
 * then « 51722 REIMS CEDEX », fill 0.45). Starting value to calibrate; measured 16/12/2026: the joined continuations of
 * the specimens fill 0.79 (06-sshrcs p8) to 0.95 (14-policing-fr p39), the address 0.45.
 * Written limits (16/12/2026): a line ending on a semicolon ends its sentence for `endsSentence`, so 14-policing-fr p90
 * (a percentage, a semicolon, then a number opening the next line) stays cut; a group of words the conventions do not mark (a proper name of
 * three words, 17-canada-account-fr p11 and p17) cannot be read; a two-word line end before a colon (11-pmogo p27) stays cut, the colon being
 * no group (`./no-break-group.ts`).
 */
const GROUP_LINE_FILL = 0.5;
/** The line spans at least `GROUP_LINE_FILL` of its width up to `marginRight`: a line a layout engine wrapped, never one
 *  that stops before half its width. Also asked by the break families (`./break-families/`). */
export const fillsItsWidth = (line: Line, marginRight: number): boolean =>
  line.right - line.left >= GROUP_LINE_FILL * (marginRight - line.left);
const nextUnitWidth = (line: Line, next: Line, marginRight: number): number =>
  next.firstGroupWidth !== undefined &&
  !endsSentence(line.text) &&
  readMarker(next.text) === undefined &&
  next.left <= line.left + SAME_LINE_PT &&
  fillsItsWidth(line, marginRight)
    ? next.firstGroupWidth
    : next.firstWordWidth;

/**
 * A GAP FAR WIDER THAN THE TEXT'S OWN LINE PITCH ends a paragraph: wider than `PITCH_BREAK_RATIO` times the segment's
 * median baseline gap AND than `PITCH_BREAK_MIN_SIZES` sizes. The absolute rule of `pdf-paragraphs.ts`
 * (`PARAGRAPH_BREAK_GAP_RATIO`, 2.2 sizes) misses a body set tight: policing report 14 p72, 12 pt set at 15.9 pt
 * (1.32 sizes), paragraphs 26 pt apart (2.17 sizes, 1.64 pitches), published as one. Both readings are required: the
 * pitch alone would cut a tight text at any loose line, the size alone is the 2.2 rule. Starting values to calibrate;
 * the two populations of that page: line gaps 1.00 to 1.05 pitches, paragraph gaps 1.62 to 1.64. Measured on 120
 * PDFs against the 27 with their Word: 59 joined paragraphs split again. In a cased script, a sentence that goes on
 * in lowercase is not cut here (decided 10/12/2026): no sentence end above and a lowercase word below keep the lines
 * together — leeds p35, a cell whose PDF opens 1.5 pitches before « business growth. », was cut after
 * « …infrastructure; and ». 120 PDFs with and without this exception: 1 page changes (leeds p35), none of the 93 pages
 * the pitch rule moved is undone. Written limits: a German noun that goes on, capitalised, and any script without case
 * (Chinese, Japanese) are still cut; an unpunctuated item whose bullet is drawn as a path, followed by a lowercase item,
 * would be joined (none seen in the 120 PDFs).
 */
const PITCH_BREAK_RATIO = 1.4;
const PITCH_BREAK_MIN_SIZES = 1.6;
/**
 * The first word of a line, read without copying the line, and only when it is a word in lowercase, maybe followed
 * by its punctuation: never an address (« https://… », leeds p38).
 */
const LOWERCASE_FIRST_WORD = /^\s*\p{Ll}[\p{L}'’-]*[,;.:!?]?(?:\s|$)/u;
const goesOnInLowercase = (line: Line, next: Line): boolean =>
  !endsSentence(line.text) && LOWERCASE_FIRST_WORD.test(next.text);
/** A line whose first letter is lowercase, after any opening blank and one opening quote or bracket (« « désescalade »,
 *  14-policing p112). */
const OPENS_LOWERCASE = /^\s*(?:[«“"‘(]\s*)?\p{Ll}/u;

/** A change of size between two lines opens a paragraph, unless `previous` ENDS at `line`'s size: its text goes on at
 *  that size. A list item opening with a run-in label set smaller (02-policing p99, « THE IMPORTANCE OF DE-ESCALATION AS
 *  A TACTICAL OPTION » at 12 pt, then « : “De- » at the body's 14.04) weighs 12 pt by its characters, and was cut from
 *  its next line in mid-word (12/12/2026). The other breaks (gap, deliberate break, marker) are still asked.
 *
 *  Two readings must agree: the size the line ends at, and the sentence going on (a lowercase letter below). The size
 *  alone, over 133 PDFs, also joined a table of contents (014 p8, « 4.4.1 INTRODUCTION 24 » then
 *  « 4.4.2 … ») and the rows of flattened tables and chart labels (05 p6, 06 p49): 19 pages, 8 of them wrong. */
export const changesSize = (previous: Line, line: Line): boolean =>
  line.fontSize !== previous.fontSize &&
  !(previous.endFontSize === line.fontSize && OPENS_LOWERCASE.test(line.text)) &&
  !continuesRunInLabel(previous, line);

/** A RUN-IN LABEL THAT WRAPS (02-policing p98, 13/12/2026): « 1. THE USE OF FORCE … STATUTE OR THE » at 12 pt, then
 *  « COMMON LAW » at 12 pt and « : A police officer … » at the body's 14.04. Weighed by characters the second line is
 *  14.04 and the size change cut the item after « OR THE ». Two readings: the next line OPENS at the size the line
 *  ENDS at, and itself switches size inside (the label ends there); and the line above ends on a word, as a label that
 *  goes on does (the rows of a chart's labels end on a year, 06-sshrcs p63). A table of contents (« 4.4.1 … 24 » then
 *  « 4.4.2 ») opens and stays at one size, and is still cut. Measured, 83 PDFs: 6 pages change — the same label on
 *  01 p81, 02 p98, 14 p111 and p113, a sentence going on into its address on 10-lpc p9; 06 p63 before the word guard. */
const continuesRunInLabel = (previous: Line, line: Line): boolean =>
  previous.endFontSize !== undefined &&
  line.startFontSize === previous.endFontSize &&
  line.startFontSize !== line.fontSize &&
  ENDS_ON_A_WORD.test(previous.text) &&
  !endsSentence(previous.text);
/** A line whose last character is a letter. */
const ENDS_ON_A_WORD = /\p{L}\s*$/u;

/** `line` opens a marker of its OWN at the same left as `previous`, or further left: a sibling item, never the wrap of
 *  `previous`, however full `previous` looked against its picture. `startsNewItem` cannot see this
 *  one — it asks for an outdent, and these items are flush with each other. Scoped to the picture rule on purpose:
 *  everywhere else `isDeliberateBreak` already separates them. */
export const opensASiblingItem = (previous: Line, line: Line): boolean =>
  readMarker(line.text) !== undefined && line.left <= previous.left + SAME_LINE_PT;

export const isWideForItsPitch = (line: Line, next: Line, medianGap: number): boolean =>
  medianGap > 0 &&
  line.y - next.y > PITCH_BREAK_RATIO * medianGap &&
  line.y - next.y > PITCH_BREAK_MIN_SIZES * next.fontSize &&
  !goesOnInLowercase(line, next);

/**
 * Two lines centred on each other do not continue a paragraph.
 *
 * `isDeliberateBreak` assumes left-aligned text against a margin, where a line's right edge says the text stopped for
 * lack of room. In a centred block that edge only says where centring put the line, so the answer would always be
 * "it did not fit" and everything would join.
 *
 * The discriminant is a comparison, not a threshold: the centres agree better than the left edges and better than
 * the right edges. Left-aligned prose fails it at once, justified prose too.
 * Trap: a hanging indent passes it (the item's first line and its continuation can share a centre);
 * `hangsFromMarker` covers that case.
 */
export const isCentredPair = (line: Pick<Line, "left" | "right">, next: Pick<Line, "left" | "right">): boolean => {
  const centre = Math.abs((line.left + line.right) / 2 - (next.left + next.right) / 2);
  return centre < Math.abs(line.left - next.left) && centre < Math.abs(line.right - next.right);
};

/**
 * A CENTRED LINE WRAPPED BY THE LAYOUT ENGINE IS NOT A DELIBERATE BREAK.
 *
 * `isCentredPair` alone splits every centred pair, so a title wrapped over two lines would come out as two headings. The
 * typographer's question comes back, asked of the CONTAINER instead of the line: a centred line is re-centred when a
 * word is added, so the room it had is everything its container leaves free —
 *
 *     ratio = (containerWidth − lineWidth) / nextFirstWordWidth
 *
 * — and the break was forced only if the next word did not fit. The word width
 * is `Line.firstWordEstimate` (character-count estimate, see `pdf-lines.ts`).
 *
 * "Fit" must mean LARGELY: a centred line's container is known less exactly than a margin. Starting value to calibrate,
 * set in the gap between two populations measured with the container found: wraps 0 to 1.26, deliberate breaks 4.09 and
 * more.
 *
 * ⚠️ WHEN THE REAL CONTAINER IS NOT DETECTED, the fallback is wider, the ratio grows, and the pair SPLITS. The value
 * columns (`valueColumnStarts`) join some of those wraps; table cells whose padding counts as room still split. No word
 * estimate or no container: split.
 *
 * WRITTEN LIMIT (16/12/2026): a FULL line followed by a short centred one is a centred pair too, and the room the full
 * line leaves is nothing, so the pair joins: a page number under a paragraph that runs on to the next page is glued to
 * it (18, first 15 pages, p7: « … en vertu de la Loi sur 6 »). It showed once that page's document read its body text
 * area right (70.8..546.2 pt); before, a header line of a landscape table left out of its grid stretched the area to
 * 691 pt and the pair split by accident. Nothing measured yet tells this pair from a centred title wrapped on a full line.
 */
const CENTRED_WRAP_RATIO = 2;

/** Whether `next` continues the centred `line`: its first word did not fit in the room the container left. */
export const continuesCentredLine = (line: Line, next: Line, containerWidth: number | undefined): boolean => {
  const word = next.firstWordEstimate;
  if (containerWidth === undefined || word === undefined || word <= 0) return false;
  return (containerWidth - (line.right - line.left)) / word < CENTRED_WRAP_RATIO;
};

/** A closed rectangle on the page: a stroked box (coloured fills do not count). */
export interface ContainerBox {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

/** The smallest closed rectangle holding both lines, the first one on a tie; `undefined` when none holds them. */
const innermostBox = (boxes: readonly ContainerBox[], line: Line, next: Line): ContainerBox | undefined => {
  const pair = [line, next];
  let innermost: ContainerBox | undefined;
  for (const box of boxes) {
    if (
      !pair.every(
        (member) =>
          member.left >= box.left && member.right <= box.right && member.y >= box.bottom && member.y <= box.top,
      )
    )
      continue;
    if (
      innermost === undefined ||
      (box.right - box.left) * (box.top - box.bottom) <
        (innermost.right - innermost.left) * (innermost.top - innermost.bottom)
    )
      innermost = box;
  }
  return innermost;
};

/**
 * The width of the container two lines share, innermost first:
 *  1. the smallest closed rectangle holding both lines;
 *  2. else the VALUE COLUMN the first line's value starts in (see
 *     `valueColumnStarts`), up to the right edge of 3 or 4;
 *  3. else the side of the page's column cut the WHOLE segment is on (the
 *     lines read together with this pair), bounded by the document's body
 *     text area. Judged on the segment, not the pair: a pair can sit left of a
 *     cut its paragraph does not respect;
 *  4. else the document's body text area (`./body-text-area.ts`).
 * Undefined when not even the text area is known, or when the first line's
 * value is in a column the next line does not start in.
 */
export const createCentredContainerReader =
  (
    boxes: readonly ContainerBox[],
    cut: { cut: number; above?: number } | undefined,
    area: { left: number; right: number } | undefined,
    valueColumns: readonly number[] = [],
  ) =>
  (line: Line, next: Line, segment: readonly Line[]): number | undefined => {
    const innermost = innermostBox(boxes, line, next);
    if (innermost !== undefined) return innermost.right - innermost.left;
    if (area === undefined) return undefined;
    let left = area.left;
    let right = area.right;
    if (cut !== undefined && segment.every((member) => cut.above === undefined || member.y >= cut.above)) {
      if (segment.every((member) => member.right <= cut.cut)) right = cut.cut;
      else if (segment.every((member) => member.left >= cut.cut)) left = cut.cut;
    }
    // A LABEL/VALUE LINE IS NOT CENTRED, IT IS LEFT-ALIGNED AT A TAB STOP. A value line then a new label may look
    // centred by accident: label and value read as one line, the text area as their container, and the new label would
    // glue to the previous value. Inside a value column the question changes:
    //  - the next line starts LEFT of the column: it opens a new label, the pair shares no container — split;
    //  - it starts in the column: a wrapped value, whose room is all on the right, so the container runs from the line's
    //    own left edge to the column's right one.
    const column = valueColumns.find(
      (x) =>
        x > left && [line.valueStart, line.left].some((start) => start !== undefined && Math.abs(start - x) <= ALIGNED),
    );
    if (column !== undefined) return next.left < column - ALIGNED ? undefined : right - line.left;
    return right - left;
  };

/** Two abscissas are the same tab stop when they are this close, in points — coordinate noise only: aligned values sit
 *  a fraction of a point apart, and the verdicts above do not move between 0.05 and 2 pt. */
const ALIGNED = SAME_LINE_PT;

/**
 * THE VALUE COLUMNS OF A PAGE — the tab stops a label/value layout puts its values at.
 *
 * TWO INDEPENDENT READINGS MUST AGREE, else no column and nothing changes:
 *  1. the VALUES of at least two lines start at the same abscissa — a value
 *     being the text after the line's widest inner gap (`Line.valueStart`).
 *     One line aligns with nothing; two is the least an alignment means;
 *  2. at least one line STARTS there with no label: a wrapped value.
 * Labels are NOT read: their ends, colons or alignment are ragged or absent
 * in real forms. Neither count is tuned: the centred-pair verdicts do not move
 * with 2 to 4 aligned values and 0 to 2 wrapped lines. Reading 2 still guards
 * the case it can: a two-column page reads as one line per ordinate, so its
 * right column aligns — but no line starts there, and nothing is inferred.
 *
 * What it finds is wider than forms, and that is known, not hidden: marker
 * lists (a bullet is a label, its text a value), borderless tables, undetected
 * columns. A column only changes a CENTRED pair whose first line's value is in
 * it. Forms whose values never wrap are missed: no reading 2.
 */
export const valueColumnStarts = (lines: readonly { left: number; valueStart?: number }[]): number[] => {
  const values = lines
    .flatMap((line) => (line.valueStart === undefined ? [] : [line.valueStart]))
    .sort((a, b) => a - b);
  const columns: number[] = [];
  for (let first = 0; first < values.length;) {
    let last = first;
    while (last + 1 < values.length && values[last + 1]! - values[first]! <= ALIGNED) last++;
    const x = values[first]!;
    if (last > first && lines.some((line) => line.left >= x - ALIGNED && line.left <= values[last]! + ALIGNED))
      columns.push(x);
    first = last + 1;
  }
  return columns;
};

/**
 * A marker on an outdented line opens an item. It separates consecutive items when no glyph advance is known and
 * `isDeliberateBreak` abstains.
 *
 * Both conditions are needed together. The outdent alone is the classic indented paragraph, whose following lines
 * come back to the margin; the marker alone is a dash inside a sentence. Without an indent, it is not a bullet.
 * The tolerance only absorbs coordinate noise.
 *
 * FLUSH SIBLINGS (10/12/2026): with no outdent, a line opening a marker of the SAME kind as the line above, at the same
 * left, opens an item too: the wrap of an item never starts with the item's marker at the marker's place. Glossary 04
 * p28, « → NSERC : … Council of Canada » then « → PSES : … », one line each from x 54.1: the longest entry sets the
 * segment's margin, so `isDeliberateBreak` found no room and glued the next entry to it.
 *
 * RIGHT-ALIGNED SIBLINGS (17/12/2026): Word sets a roman numbering right-aligned, so « v. » starts 2.4 pt RIGHT of
 * « iv. » and their texts start on one x (10-lpc p7: 108.7 and 111.1 pt, texts at 128.7 pt): « v. » was glued under
 * « iv. ». A line whose marker is a run of its own (`lead`), of the same kind as the line above's own marker run, with
 * its text on the same x as the line above's text, opens an item. The two readings (the markers' kind, the texts' x)
 * must agree; a marker glued to its text has no text x to compare and stays out.
 */
export const startsNewItem = (line: Line, next: Line): boolean => {
  const marker = readMarker(next.text);
  if (marker === undefined) return false;
  const isSameKind = readMarker(line.text)?.kind === marker.kind;
  const isFlushSibling = Math.abs(line.left - next.left) <= SAME_LINE_PT && isSameKind;
  return line.left - next.left > SAME_LINE_PT || isFlushSibling || (isSameKind && isTextAlignedSibling(line, next));
};

/** Both lines open on a marker run of their own, and their texts start on one x. */
const isTextAlignedSibling = (line: Line, next: Line): boolean =>
  line.lead !== undefined &&
  next.lead !== undefined &&
  readMarker(`${line.lead.text.trim()} `) !== undefined &&
  readMarker(`${next.lead.text.trim()} `) !== undefined &&
  Math.abs(line.lead.nextLeft - next.lead.nextLeft) <= SAME_LINE_PT;

/**
 * A marker line and the indented line after it are an item and its continuation, never a centred block: without this
 * guard `isCentredPair` cuts an item with a hanging indent after its first line.
 *
 * A SUB-BULLET UNDER AN ITEM IS NOT ITS CONTINUATION: a word processor may draw the second-level bullet as « o »,
 * indented past the item's TEXT, so the pair looks like a hanging indent. The guard is false when ALL of: (i) the item's
 * text start is known (the marker line's `lead`, or its first word's end when the marker is glued to its text);
 * (ii) the next line starts further right than the item's text; (iii) the next line
 * itself opens like a bullet (one character, then a blank of at least one body size, i.e. a tab). It decides nothing
 * itself: it hands the pair back to `isDeliberateBreak` / centred pairs. (iii) keeps a date wrapped and indented under
 * its reference one paragraph.
 *
 * Written limits: (a) only one-character sub-markers (« o », « - », « ▪ »);
 * « a. », « (i) », « 1. » stay glued. (b) only when the bullet is its own
 * text run (a symbol font); a bullet in the body font gives one item
 * « • text »: `lead.nextLeft` is then past the item's text start and (ii) holds
 * the line. (c) the same glue existed with a KNOWN
 * indented sub-marker (« ▪ »): `startsNewItem` asks for an outdent, not an
 * indent; (iii) covers it as well.
 */
export const hangsFromMarker = (line: Line, next: Line): boolean =>
  next.left - line.left > SAME_LINE_PT && readMarker(line.text) !== undefined && !isSubBulletUnder(line, next);

/**
 * AN ITEM'S MARKER LINE THAT STOPS SHORT goes on after a LINE BREAK inside the item (« 1. Leaders » then « Leaders set
 * the vision… », toolkit 03 p7 and its French twin 15 p8): `hangsFromMarker` keeps the pair from the centred rule and
 * the deliberate-break rule alike, which glued a bold item label to its text. Not a new paragraph: the list would end
 * there, its markers turned to text (measured, 120 PDFs). Two readings: the segment's margin, AND the next line itself
 * reaching past the marker line's end plus its first word. The margin alone cut 23-inca p10 mid-sentence, a segment
 * margin taken out to the page number at 538.7 while the text stops near 528. Measured, 120 PDFs: 18 pages, 12 joins
 * the Word contradicts repaired, no word moved.
 */
export const stopsShortAfterMarker = (line: Line, next: Line, marginRight: number, pitch?: number): boolean =>
  hangsFromMarker(line, next) &&
  (isDeliberateBreak(line, next, Math.min(marginRight, next.right)) ||
    leavesRoomForTheWholeLine(line, next, marginRight, pitch));

/** THE WHOLE NEXT LINE WOULD HAVE FITTED in the room the marker line left, with the spare of `isDeliberateBreak`, AND
 *  the next line sits further below than the segment's pitch: the second reading of `stopsShortAfterMarker` when the
 *  next line is short itself (51-Programme p6 and p7, 17/12/2026: « • Nombres complexes : point de vue algébrique »
 *  stops at 329.7 against 524.5, and « Contenus », 50.9 pt, the sub-heading of the item, was glued to it). Not the first
 *  word only: a margin set too wide (23-inca p10, out to the page number) still leaves less room than a whole line of
 *  text. Not the room alone either: 55-PA p16 « ▪ … information obtained in » (482.2) then « confidence; » (56.4 pt)
 *  left 90 pt against a margin of 572.8 set wider than the list's own measure. The pitch tells them apart (starting
 *  value to calibrate, 17/12/2026): the wrapped item's line sits at the pitch (12.7 pt for 12.8), the sub-headings 4.2 to
 *  4.3 pt below it (Word's space before a paragraph); beyond the coordinate noise (`SAME_LINE_PT`) is not a wrap.
 *  AT THE PITCH, A COLON says it too (18/12/2026, 31-Guide p1: « • si vous avez déjà un compte sur … : » then « cliquez sur
 *  « J’ai déjà un compte » », 168.7 pt in 185 pt of room): the marker line announces, and all of the next line would
 *  have fitted after it. */
const leavesRoomForTheWholeLine = (line: Line, next: Line, marginRight: number, pitch: number | undefined): boolean =>
  next.firstWordWidth > 0 &&
  (ENDS_ON_A_COLON.test(line.text) || (pitch !== undefined && line.y - next.y - pitch > SAME_LINE_PT)) &&
  marginRight - line.right - (next.right - next.left) >= DELIBERATE_BREAK_SPARE_EM * line.fontSize;

const ENDS_ON_A_COLON = /:\s?$/u;

/**
 * A SUB-HEADING UNDER A BULLETED HEADING is a paragraph of its own, not a line of the item (18/12/2026). 51-Programme p6
 * and p7: « • Nombres complexes : point de vue algébrique », then « Contenus », « Capacités attendues », « Démonstrations »,
 * all of one rank, each over its dashed items. « Contenus » alone stood inside the bullet, its items a level deeper than
 * the others'. Two readings that must agree: the PLACE (neither at the bullet nor at its text) and the AUTHOR'S BREAK
 * (the whole line would have fitted above, and it sits further below than the pitch). At the item's text x, the line
 * stays in the item (`stopsShortAfterMarker`, toolkit 03 p7 « 1. Leaders »).
 */
export const isSubHeadingUnderBullet = (line: Line, next: Line, marginRight: number, pitch?: number): boolean =>
  standsBetweenTabbedBulletAndText(line, next) && leavesRoomForTheWholeLine(line, next, marginRight, pitch);

/** `next` is a one-character bullet indented past the item's text, which starts where the marker line's `lead` ends.
 *  An item whose marker is glued to its text in ONE run has no `lead` (« - que l’Emprunteur produise … : », 47-GrandSoissons
 *  p8, 13/12/2026): its text then starts after its first word, the marker. Same three conditions otherwise; (iii) still
 *  keeps a wrapped word or date hung. */
const isSubBulletUnder = (line: Line, next: Line): boolean => {
  if (next.lead === undefined) return false;
  const itemTextLeft = line.lead?.nextLeft ?? line.left + line.firstWordWidth;
  if (next.left - itemTextLeft <= SAME_LINE_PT) return false;
  return next.lead.text.trim().length === 1 && next.lead.nextLeft - next.left >= next.fontSize;
};

/** Leader dots a contents line needs before its page number. Starting value to calibrate: a prose line ending in three
 *  dots and a number is not matched (an ellipsis is 3 dots). */
const LEADER_DOTS_THRESHOLD = 4;
// A roman page number is a STRICT roman numeral of at most 6 letters, all lower or all upper case: « civil » is not one.
const ROMAN_LOWER = "(?=[ivxlc]{1,6}\\s*$)c{0,3}(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})";
const ROMAN_UPPER = "(?=[IVXLC]{1,6}\\s*$)C{0,3}(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})";
const PAGE_NUMBER = `(?:\\d{1,4}|${ROMAN_LOWER}|${ROMAN_UPPER})`;
/** 🔴 SECURITY BOUND: the regex is end-anchored, so only this many trailing characters can matter, and a hostile line of
 *  thousands of dots is never rescanned quadratically. */
const LEADER_TAIL_CHARS = 40;
const leaderThenPage = (dots: number): RegExp =>
  new RegExp(`(?:\\.{${dots},}|…{2,}|(?:\\. ){${dots},})\\s*${PAGE_NUMBER}\\s*$`);
const LEADER_THEN_PAGE = leaderThenPage(LEADER_DOTS_THRESHOLD);
/** The shortest leader Word leaves when an entry nearly fills its line: two dots (01-use_of_force, 02-policing and
 *  14-policing p5, 55-PA p2: « … by Police .. 81 »; measured 15/12/2026 on the 1179 pages of docx-heading-reel,
 *  docx-reel and pdf: the 4 blocks ending in 2 or 3 dots and a number are all contents entries). Too short for the paragraph
 *  reader (an ellipsis is 3 dots); the alignment reads it (`./alignment-families/table-of-contents-line.ts`). */
const SHORT_LEADER_DOTS = 2;
const SHORT_LEADER_THEN_PAGE = leaderThenPage(SHORT_LEADER_DOTS);

/**
 * A CONTENTS LINE ENDS ITS PARAGRAPH. A table of contents line reaches the right margin with its page number, at the body
 * size, at the normal gap: nothing else in the layout says the next entry is a new one, and a whole table of contents
 * would merge into one paragraph. Only the DOTTED form is read: leader dots, then a page number. The variant with the
 * number after a wide inner gap was tried and NOT coded: it also splits borderless tables.
 */
export const endsWithPageLeader = (text: string): boolean => LEADER_THEN_PAGE.test(text.slice(-LEADER_TAIL_CHARS));

const ENDS_IN_PAGE_NUMBER = new RegExp(`\\s${PAGE_NUMBER}\\s*$`);
/** A line whose last word is a page number (digits, or a strict roman numeral), leader or not. */
export const endsWithPageNumber = (text: string): boolean => ENDS_IN_PAGE_NUMBER.test(text.slice(-LEADER_TAIL_CHARS));

/** A contents line by a looser reading: leader dots from two on, then a page number. A prose line ending in an ellipsis
 *  and a number reads so too: only a judgement that costs little when wrong may use it. */
export const endsWithShortPageLeader = (text: string): boolean =>
  SHORT_LEADER_THEN_PAGE.test(text.slice(-LEADER_TAIL_CHARS));

/** `line` ends an entry of a table of contents. A leader Word shortened to two or three dots (`endsWithShortPageLeader`,
 *  the looser reading) ends one when the next line is a full contents line: two readings agree (10-lpc p3, « … (TUPE) ...
 *  19 » glued « SECTION 5 »). */
export const endsContentsEntry = (line: Line, next: Line): boolean =>
  endsWithPageLeader(line.text) || (endsWithShortPageLeader(line.text) && endsWithPageLeader(next.text));

/** The line's first ink run is a raised note NUMBER or mark (« 1 », « (1) », « * »: `superscript/`): the line opens a
 *  note, whatever the line above it looked like — a note that fills its line to the margin would otherwise swallow the
 *  next one. A call INSIDE a line decides nothing. */
export const opensWithNoteNumber = (line: Line): boolean => {
  const first = line.runs.find((run) => run.text.trim() !== "");
  return first?.isSuperscript === true && /^(?:\d+|\(\d{1,2}\)|\*{1,3})$/u.test(first.text.trim());
};
