/** Which characters of a PDF page carry a hyperlink: the page's link annotations tied to the words their rectangle
 *  covers.
 *  NOT here: reading the annotations (`extractor/pdf-links-ours.ts`, through `extractor/pdf-source.ts`), rewriting a
 *  target into an internal form (the publisher's application), nor writing the link into the text
 *  (`lines/pdf-lines.ts`, `paragraphs/pdf-paragraphs.ts`). */

/**
 * WHAT THE DOCUMENT DECLARES. A `/Link` annotation (ISO 32000-1 §12.5.6.5) is a rectangle (`/Rect`, §12.5.2) with
 * an action; a URI action (§12.6.4.7) names the target. Nothing in the file says WHICH WORDS the link is on: the
 * rectangle is laid over the painted text, and the words are found by geometry. A producer draws it a little
 * larger or smaller than the text (an overhang over the next character, small rectangles over the spaces, a start
 * inside the first glyph).
 *
 * THE TIE RULE, and why it has no threshold:
 *  1. A glyph belongs to a rectangle when its CENTRE lies inside it. The overhangs are smaller than half a glyph, so a
 *     centre reads them right without a tolerance to calibrate.
 *  2. A WORD (letters, digits and their marks) is covered when all its glyphs are, untouched when none is. Some
 *     but not all: the rectangle cuts a word, and that link ABSTAINS everywhere — text unchanged.
 *  3. A word covered by two links with different targets: both abstain. The same target twice is one link: its
 *     rectangles are read together for rule 2 (a word they hold whole between them is covered, never cut).
 *  4. Punctuation glued to a linked word (« / » ending a URL, « . » inside one) carries the link while its own
 *     glyph centre is inside the rectangle, so « (example.com) » keeps its parentheses outside. Spaces and
 *     punctuation BETWEEN two characters of the same link carry it too: « Data Protection Act » is one link.
 *  5. A run whose glyphs do not read as its text (the two readings of `letter-spacing/pdf-letter-spacing.ts`) or a rotated run
 *     cannot be placed: every link touching it abstains.
 * Only the targets the page may publish are kept (`./link-schemes.ts#PUBLISHED_LINK_SCHEME_PATTERN`: http, https, mailto); another
 * target — `javascript:`, `file:`, `tel:`, `ftp:`, internal forms — leaves the text plain.
 *
 * A TABLE CELL is built from glyphs, not runs (`tables/render/pdf-table-render.ts`): it reads the same tie, per glyph
 * (`buildPageLinkTie`), never a second geometry.
 *
 * KNOWN LIMITS, written: a word painted as two runs is judged as two words; a page whose text has no glyph positions
 * (a scan read by another reader) has no link.
 *
 * WRITTEN LIMIT (17/12/2026): the tie follows the FILE, never the paint. A rectangle laid over words painted like body
 * text still makes them a link: 07-moj p17 links « if you are » after the blue « ICO website » (two more rectangles,
 * same URI); p18 links the white labels « Schedule 1, Part 1 conditions »; 282-dsfa p6 links the black heading « 6.7
 * Automatisierte Entscheidungen… ». The reverse holds too: a blue underlined address with no annotation (07-moj p5, p9,
 * p23, p25) stays plain. Paint as a second reading was measured on the fixtures (435 tied links, 30 files): 64 links
 * share the colour of the text around them, and the three that mix colours inside one target are, twice out of three,
 * real links painted black and underlined (10-lpc p46, 14-policing-fr p8). Colour alone cannot decide; underline is not
 * read here. Whether a link must LOOK like one is the owner's decision, not this file's.
 */

import type { GlyphFragment } from "../extractor/glyph-positions";
import { findRunGlyphs, sortByBaseline, type GlyphWindowOptions } from "../layout";
import type { PdfLinkSpan } from "../model";
import { PUBLISHED_LINK_SCHEME_PATTERN } from "./link-schemes";
import type { PdfLinkAnnotation, PdfTextRun } from "../extractor/pdf-source";

/** The window of a link (`layout/glyph-window.ts`): the glyph centre inside the run's box, on the run's baseline within
 *  a quarter em. Moved from `extractor/glyph-window.ts` on 11/12/2026, now this module's own (the baseline reach copied
 *  that day from the same file, where the letter-spacing window shared it). */
/** The most glyphs one baseline band may hold for a run to be tied to its links (`layout/glyph-window.ts#maxBandGlyphs`):
 *  a line holds a few hundred; past this the run carries no link. Bound of the review of 12/12/2026. */
const MAX_BAND_GLYPHS = 10_000;
const CENTRE_WINDOW: GlyphWindowOptions = {
  baselineEm: 0.25,
  anchor: "centre",
  leftSlackEm: 0,
  rightTrimEm: 0,
  maxBandGlyphs: MAX_BAND_GLYPHS,
};

/** 🔴 SECURITY BOUND: the most kept links one page may carry; beyond it the page gets none (its text is unchanged).
 *  Starting value to calibrate, well above the links of a real page; a hostile page can declare tens of thousands, and
 *  each costs a pass over the runs it touches. */
export const PDF_MAX_LINKS_PER_PAGE = 500;

const WORD_CHARACTER = /[\p{L}\p{N}\p{M}]/u;
const WORDS = /[\p{L}\p{N}\p{M}]+/gu;
const SPACE = /\s/u;

type Rect = PdfLinkAnnotation["rect"];

/** Rule 1: the glyph's centre lies inside the rectangle, borders included. */
const centreIn = (rect: Rect, glyph: GlyphFragment): boolean => {
  const x = glyph.x + glyph.width / 2;
  const y = glyph.y + glyph.height / 2;
  return x >= rect[0] && x <= rect[2] && y >= rect[1] && y <= rect[3];
};

/** Whether the run's box (its width, its font size high) meets the rectangle. */
const touches = (rect: Rect, run: PdfTextRun): boolean =>
  run.x <= rect[2] && run.x + run.width >= rect[0] && run.y <= rect[3] && run.y + run.fontSize >= rect[1];

/** One glyph per non-space code unit of `text`, or `undefined` when the glyphs do not read as the text. */
const mapGlyphsToCodeUnits = (
  text: string,
  glyphs: readonly GlyphFragment[],
): (GlyphFragment | undefined)[] | undefined => {
  if (glyphs.map((glyph) => glyph.text).join("") !== text.replace(/\s+/gu, "")) return undefined;
  const glyphAt: (GlyphFragment | undefined)[] = [];
  let glyphIndex = 0;
  let usedCodeUnits = 0;
  for (let index = 0; index < text.length; index++) {
    if (SPACE.test(text[index]!)) {
      glyphAt.push(undefined);
      continue;
    }
    const glyph = glyphs[glyphIndex]!;
    glyphAt.push(glyph);
    if (++usedCodeUnits >= glyph.text.length) {
      glyphIndex++;
      usedCodeUnits = 0;
    }
  }
  return glyphAt;
};

/** The first pass of `fillBetween`: for each code unit, the link of the nearest character before it that is linked or a
 *  word character, read across spaces and punctuation; `undefined` when that character is an unlinked word, or none. */
function findLinksToTheLeft(text: string, linkAt: readonly (number | undefined)[]): (number | undefined)[] {
  const left: (number | undefined)[] = new Array<number | undefined>(text.length).fill(undefined);
  let last: number | undefined;
  for (let index = 0; index < text.length; index++) {
    left[index] = last;
    const link = linkAt[index];
    if (link !== undefined) last = link;
    else if (WORD_CHARACTER.test(text[index]!)) last = undefined;
  }
  return left;
}

/** Rule 4, between: the spaces and punctuation flanked by two characters of the same target take it. `linkAt` holds
 *  an index per code unit of `text`, filled in place; `targetOf` names an index's target. */
export const fillBetween = (text: string, linkAt: (number | undefined)[], targetOf: (link: number) => string): void => {
  // Two passes, never a scan per character: a dot leader of n dots would cost n².
  const left = findLinksToTheLeft(text, linkAt);
  let next: number | undefined;
  for (let index = text.length - 1; index >= 0; index--) {
    const link = linkAt[index];
    const isWord = WORD_CHARACTER.test(text[index]!);
    const before = left[index];
    if (
      link === undefined &&
      !isWord &&
      before !== undefined &&
      next !== undefined &&
      targetOf(before) === targetOf(next)
    )
      linkAt[index] = before;
    // `next` is read from the ORIGINAL marks: a character filled here was unlinked punctuation, transparent either way.
    if (link !== undefined) next = link;
    else if (isWord) next = undefined;
  }
};

/**
 * The link spans of each run of one page — only runs that carry one are in the map. Pure: same inputs, same spans.
 */
export const findPageLinkSpans = <T extends PdfTextRun>(
  runs: readonly T[],
  glyphs: readonly GlyphFragment[],
  annotations: readonly PdfLinkAnnotation[],
): Map<T, PdfLinkSpan[]> => buildPageLinkTie(runs, glyphs, annotations).spansByRun;

/** A run whose words some link covers: its glyph per code unit, and each covered word with the links that cover it. */
type PlacedRun<T> = {
  readonly run: T;
  readonly at: readonly (GlyphFragment | undefined)[];
  readonly words: readonly CoveredWord[];
};

/** A word of a run, `[start, end)` in code units, and the links that cover all its glyphs. */
type CoveredWord = { readonly start: number; readonly end: number; readonly links: readonly number[] };

/** Rules 1 to 3: ties each word of each run to the links whose rectangle holds the centre of all its glyphs. A link
 *  that is only partly on a word, that covers one word with another target, or that sits on a run the glyphs do not
 *  read (rotated, or glyphs that do not spell the text) is added to `abstained`: it ties nothing anywhere. */
function tieWordsToLinks<T extends PdfTextRun>(
  runs: readonly T[],
  links: readonly PdfLinkAnnotation[],
  glyphsByBaseline: readonly GlyphFragment[],
  abstained: Set<number>,
): PlacedRun<T>[] {
  const placed: PlacedRun<T>[] = [];
  for (const run of runs) {
    if (run.text.trim().length === 0) continue;
    const touching = links.flatMap((link, index) => (touches(link.rect, run) ? [index] : []));
    if (touching.length === 0) continue;
    const at = run.isRotated
      ? undefined
      : mapGlyphsToCodeUnits(run.text, findRunGlyphs(run, glyphsByBaseline, CENTRE_WINDOW));
    if (at === undefined) {
      for (const index of touching) abstained.add(index);
      continue;
    }
    const words: CoveredWord[] = [];
    for (const match of run.text.matchAll(WORDS)) {
      const start = match.index;
      const end = start + match[0].length;
      const wordGlyphs = [...new Set(at.slice(start, end))].filter(
        (glyph): glyph is GlyphFragment => glyph !== undefined,
      );
      const covering = findCoveringLinks(wordGlyphs, touching, links, abstained);
      if (covering.length > 0) words.push({ start, end, links: covering });
    }
    if (words.length > 0) placed.push({ run, at, words });
  }
  return placed;
}

/** Rules 2 and 3 for one word: the touching links of the targets whose rectangles, TOGETHER, hold the centre of every
 *  glyph of the word — rectangles of one target are one link (rule 3), so one that reaches into a word another of its
 *  target holds whole does not cut it (40-school p4, 17/12/2026: Word splits a link into overlapping rectangles, the
 *  last starting inside the « t » of « gov.scot »). The rectangles of a target that hold some of the glyphs only, and
 *  every covering link when they name different targets, are added to `abstained`. */
function findCoveringLinks(
  wordGlyphs: readonly GlyphFragment[],
  touching: readonly number[],
  links: readonly PdfLinkAnnotation[],
  abstained: Set<number>,
): number[] {
  const holdingByTarget = new Map<string, number[]>();
  for (const index of touching) {
    if (!wordGlyphs.some((glyph) => centreIn(links[index]!.rect, glyph))) continue;
    const url = links[index]!.url;
    // Pushed in place: a copy per link cost k² for the k rectangles of one target on a word (up to
    // `PDF_MAX_LINKS_PER_PAGE`, 500, on every word of the run; review of 17/12/2026).
    const holding = holdingByTarget.get(url);
    if (holding === undefined) holdingByTarget.set(url, [index]);
    else holding.push(index);
  }
  const covering: number[] = [];
  let coveringTargets = 0;
  for (const holding of holdingByTarget.values()) {
    const isCovered = wordGlyphs.every((glyph) => holding.some((index) => centreIn(links[index]!.rect, glyph)));
    if (isCovered) {
      covering.push(...holding);
      coveringTargets++;
    } else for (const index of holding) abstained.add(index);
  }
  if (coveringTargets > 1) for (const index of covering) abstained.add(index);
  return covering;
}

/** Rule 4, glued punctuation: outward from a linked word character, in both directions, while the glyph centre stays
 *  in a live rectangle of the link's target (rule 3: its rectangles are one link — 40-school p4, 17/12/2026, the « ) »
 *  of « (LfS) » lies in the next rectangle of the same URI). Fills `linkAt` in place. */
function extendGluedPunctuation(
  text: string,
  at: readonly (GlyphFragment | undefined)[],
  linkAt: (number | undefined)[],
  links: readonly PdfLinkAnnotation[],
  abstained: ReadonlySet<number>,
): void {
  const isInsideTarget = (link: number, glyph: GlyphFragment): boolean =>
    links.some(
      (other, index) => other.url === links[link]!.url && !abstained.has(index) && centreIn(other.rect, glyph),
    );
  for (let index = 0; index < text.length; index++) {
    const link = linkAt[index];
    if (link === undefined || !WORD_CHARACTER.test(text[index]!)) continue;
    for (const step of [-1, 1]) {
      for (
        let neighbour = index + step;
        neighbour >= 0 && neighbour < text.length && linkAt[neighbour] === undefined;
        neighbour += step
      ) {
        const glyph = at[neighbour];
        if (WORD_CHARACTER.test(text[neighbour]!) || glyph === undefined || !isInsideTarget(link, glyph)) break;
        linkAt[neighbour] = link;
      }
    }
  }
}

/** The link of each code unit of a placed run (an index into `links`), or `undefined`: its words that a live link covers,
 *  then rule 4 (glued punctuation, then `fillBetween`). */
function computeLinkPerCodeUnit<T extends PdfTextRun>(
  { run, at, words }: PlacedRun<T>,
  links: readonly PdfLinkAnnotation[],
  abstained: ReadonlySet<number>,
): (number | undefined)[] {
  const text = run.text;
  const linkAt: (number | undefined)[] = new Array<number | undefined>(text.length).fill(undefined);
  for (const word of words) {
    const live = word.links.find((index) => !abstained.has(index));
    if (live !== undefined) linkAt.fill(live, word.start, word.end);
  }
  extendGluedPunctuation(text, at, linkAt, links, abstained);
  fillBetween(text, linkAt, (index) => links[index]!.url);
  return linkAt;
}

/** Notes each glyph's link in `glyphLink`: its href, or `null` when two characters it paints disagree. */
function noteGlyphLinks(
  glyphLink: Map<GlyphFragment, string | null>,
  at: readonly (GlyphFragment | undefined)[],
  linkAt: readonly (number | undefined)[],
  links: readonly PdfLinkAnnotation[],
): void {
  for (let index = 0; index < linkAt.length; index++) {
    const glyph = at[index];
    if (glyph === undefined) continue;
    const href = linkAt[index] === undefined ? null : links[linkAt[index]!]!.url;
    const seen = glyphLink.get(glyph);
    if (seen === undefined) glyphLink.set(glyph, href);
    else if (seen !== href) glyphLink.set(glyph, null);
  }
}

/** The spans of a run: maximal stretches of code units with the same target. */
function buildSpans(linkAt: readonly (number | undefined)[], links: readonly PdfLinkAnnotation[]): PdfLinkSpan[] {
  const spans: PdfLinkSpan[] = [];
  for (let index = 0; index < linkAt.length; index++) {
    const link = linkAt[index];
    if (link === undefined) continue;
    const href = links[link]!.url;
    const last = spans[spans.length - 1];
    if (last !== undefined && last.end === index && last.href === href) last.end = index + 1;
    else spans.push({ start: index, end: index + 1, href });
  }
  return spans;
}

/** The tie of one page, read two ways: per run (`spansByRun`, for the page flow) and per glyph (`hrefByGlyph`, for
 *  a table cell, built from glyphs — `tables/render/pdf-table-render.ts`). One tie, so the two cannot disagree: a glyph takes the
 *  link of the characters it paints, and none when they carry different ones. A space glyph is never in it — no run
 *  character is placed on one — and takes a link in its cell by rule 4 (`fillBetween`). */
export const buildPageLinkTie = <T extends PdfTextRun>(
  runs: readonly T[],
  glyphs: readonly GlyphFragment[],
  annotations: readonly PdfLinkAnnotation[],
): { spansByRun: Map<T, PdfLinkSpan[]>; hrefByGlyph: Map<GlyphFragment, string> } => {
  const spansByRun = new Map<T, PdfLinkSpan[]>();
  const hrefByGlyph = new Map<GlyphFragment, string>();
  const links = annotations.filter((link) => PUBLISHED_LINK_SCHEME_PATTERN.test(link.url));
  if (links.length === 0 || links.length > PDF_MAX_LINKS_PER_PAGE) return { spansByRun, hrefByGlyph };

  // No space glyph, and the glyph CENTRE decides (same rule as the tie above): `glyph-window.ts` says why letter-spacing differs.
  const glyphsByBaseline = sortByBaseline(glyphs.filter((glyph) => !glyph.isSpace && glyph.text.trim().length > 0));
  const abstained = new Set<number>();
  const placed = tieWordsToLinks(runs, links, glyphsByBaseline, abstained);

  // A glyph's link, or `null`: no link, or two characters it paints that disagree.
  const glyphLink = new Map<GlyphFragment, string | null>();
  for (const placedRun of placed) {
    const linkAt = computeLinkPerCodeUnit(placedRun, links, abstained);
    noteGlyphLinks(glyphLink, placedRun.at, linkAt, links);
    const spans = buildSpans(linkAt, links);
    if (spans.length > 0) spansByRun.set(placedRun.run, spans);
  }
  bridgeAcrossRuns(runs, glyphsByBaseline, links, abstained, spansByRun, glyphLink);
  glueAcrossRuns(runs, glyphsByBaseline, links, abstained, spansByRun, glyphLink);
  for (const [glyph, href] of glyphLink) if (href !== null) hrefByGlyph.set(glyph, href);
  return { spansByRun, hrefByGlyph };
};

/** The glyphs that paint the code units [from, to) of a run (none for blanks), or `undefined` when its glyphs do not
 *  read as its text. */
function findRangeGlyphs(
  run: PdfTextRun,
  glyphsByBaseline: readonly GlyphFragment[],
  from: number,
  to: number,
): GlyphFragment[] | undefined {
  if (run.isRotated) return undefined;
  const at = mapGlyphsToCodeUnits(run.text, findRunGlyphs(run, glyphsByBaseline, CENTRE_WINDOW));
  if (at === undefined) return undefined;
  return [...new Set(at.slice(from, to))].filter((glyph): glyph is GlyphFragment => glyph !== undefined);
}

/** Whether the point (x, y) lies inside a live rectangle of the target `href`, borders included. */
const isInsideTarget = (
  links: readonly PdfLinkAnnotation[],
  abstained: ReadonlySet<number>,
  href: string,
  x: number,
  y: number,
): boolean =>
  links.some(
    (link, index) =>
      link.url === href &&
      !abstained.has(index) &&
      x >= link.rect[0] &&
      x <= link.rect[2] &&
      y >= link.rect[1] &&
      y <= link.rect[3],
  );

/** Whether `run` lies on the baseline of `other`, within the link window's quarter em. */
const isOnBaseline = (run: PdfTextRun, other: PdfTextRun): boolean =>
  Math.abs(run.y - other.y) <= CENTRE_WINDOW.baselineEm * other.fontSize;

/** A run that may sit between two pieces of one link: no word, no link of its own, upright. */
const isBetweenRun = <T extends PdfTextRun>(run: T, spansByRun: ReadonlyMap<T, PdfLinkSpan[]>): boolean =>
  !run.isRotated && !spansByRun.has(run) && !WORD_CHARACTER.test(run.text);

/**
 * Rule 4 ACROSS RUNS: the punctuation and blanks between the last linked character of one run and the first of a later
 * run on its baseline, through runs that hold no word, take the link when both ends carry the same target. Two readings
 * must agree: that target on both sides; and the centre of each glyph between them, and the box of each blank run between
 * them, inside a live rectangle of that target (rule 1). Else the text between stays plain.
 *  - 16/12/2026, 15-trousse p14: the two hyphens of « SPAC.DGSGCHHubinfo-HCMSBHubinfo.PSPC@tpsgc-pwgsc.gc.ca », set in
 *    another font, are runs of their own; the address was three links with two plain hyphens.
 *  - 17/12/2026, 40-school p4: Word paints « Putting Learners … Education - gov.scot (www.gov.scot) » with each space
 *    between two runs as a run of its own, and the « - » at the end of a run; the entry was four links.
 */
function bridgeAcrossRuns<T extends PdfTextRun>(
  runs: readonly T[],
  glyphsByBaseline: readonly GlyphFragment[],
  links: readonly PdfLinkAnnotation[],
  abstained: ReadonlySet<number>,
  spansByRun: Map<T, PdfLinkSpan[]>,
  glyphLink: Map<GlyphFragment, string | null>,
): void {
  for (let index = 0; index < runs.length; index++) {
    const before = runs[index]!;
    const beforeSpans = spansByRun.get(before);
    const lastSpan = beforeSpans?.at(-1);
    if (beforeSpans === undefined || lastSpan === undefined || WORD_CHARACTER.test(before.text.slice(lastSpan.end)))
      continue;
    let next = index + 1;
    while (next < runs.length && isBetweenRun(runs[next]!, spansByRun) && isOnBaseline(runs[next]!, before)) next++;
    const after = runs[next];
    const afterSpans = after === undefined ? undefined : spansByRun.get(after);
    const firstSpan = afterSpans?.[0];
    if (after === undefined || afterSpans === undefined || firstSpan === undefined) continue;
    if (firstSpan.href !== lastSpan.href || !isOnBaseline(after, before)) continue;
    if (WORD_CHARACTER.test(after.text.slice(0, firstSpan.start))) continue;

    const href = lastSpan.href;
    const isInside = (x: number, y: number): boolean => isInsideTarget(links, abstained, href, x, y);
    const middle = runs.slice(index + 1, next);
    const ranges = [
      findRangeGlyphs(before, glyphsByBaseline, lastSpan.end, before.text.length),
      ...middle.map((run) => findRangeGlyphs(run, glyphsByBaseline, 0, run.text.length)),
      findRangeGlyphs(after, glyphsByBaseline, 0, firstSpan.start),
    ];
    if (ranges.some((range) => range === undefined)) continue;
    const between = ranges.flatMap((range) => range ?? []);
    if (!between.every((glyph) => isInside(glyph.x + glyph.width / 2, glyph.y + glyph.height / 2))) continue;
    const blanks = middle.filter((run) => run.text.trim() === "");
    if (!blanks.every((run) => isInside(run.x + run.width / 2, run.y + run.fontSize / 2))) continue;
    // The middle of the stretch between the two runs too: two columns that share a baseline have no rectangle there.
    if (!isInside((before.x + before.width + after.x) / 2, before.y + before.fontSize / 2)) continue;

    beforeSpans[beforeSpans.length - 1] = { ...lastSpan, end: before.text.length };
    for (const run of middle) spansByRun.set(run, [{ start: 0, end: run.text.length, href }]);
    afterSpans[0] = { ...firstSpan, start: 0 };
    for (const glyph of between) glyphLink.set(glyph, href);
    index = next - 1;
  }
}

/** The brackets a link may close or open across runs, by their partner. */
const CLOSER_OF: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };
const OPENER_OF: Readonly<Record<string, string>> = { ")": "(", "]": "[", "}": "{" };

/**
 * Rule 4, a BRACKET painted as a run of its own ACROSS RUNS (17/12/2026, 40-school p4): the « ) » of « (LfS) » and of
 * « (education.gov.scot) » is a run of its own at the end of its line, with no link after it for `bridgeAcrossRuns`, and
 * the link read « (LfS ». A run of punctuation next to a link on its baseline takes the link for its ONE bracket that
 * closes a bracket the link opened (or opens one it closes), when that bracket's glyph centre and the middle of the
 * stretch between the two runs lie inside a live rectangle of the target. Tried and set aside the same day: gluing any
 * punctuation whose centre lies in a rectangle — Word's rectangles overhang the black, non-underlined full stop or comma
 * painted after a link (07-moj p19 « webpage. », 12-orn p2 « lio@ontario.ca. »): 90 pages of 30 files changed, the
 * link taking a mark the PDF does not show as part of it.
 */
function glueAcrossRuns<T extends PdfTextRun>(
  runs: readonly T[],
  glyphsByBaseline: readonly GlyphFragment[],
  links: readonly PdfLinkAnnotation[],
  abstained: ReadonlySet<number>,
  spansByRun: Map<T, PdfLinkSpan[]>,
  glyphLink: Map<GlyphFragment, string | null>,
): void {
  for (let index = 0; index < runs.length; index++) {
    const run = runs[index]!;
    if (!isBetweenRun(run, spansByRun) || run.text.trim() === "") continue;
    const at = run.isRotated
      ? undefined
      : mapGlyphsToCodeUnits(run.text, findRunGlyphs(run, glyphsByBaseline, CENTRE_WINDOW));
    if (at === undefined) continue;
    const context = { runs, at, links, abstained, spansByRun };
    const span = glueBracket(context, index, true) ?? glueBracket(context, index, false);
    if (span === undefined) continue;
    spansByRun.set(run, [span]);
    const glyph = at[span.start];
    if (glyph !== undefined && !glyphLink.has(glyph)) glyphLink.set(glyph, span.href);
  }
}

/** 🔴 SECURITY BOUND: the most runs `readLinkText` reads for one bracket, so that a hostile page of many bracket runs
 *  along one long link costs no square. A real link spans a few runs; a bracket further than this stays plain. */
const MAX_LINK_RUNS_READ = 64;

/** The text of the link `href` read from run `from` outward (backward when `backward`), over the runs that carry it. */
function readLinkText<T extends PdfTextRun>(
  runs: readonly T[],
  spansByRun: ReadonlyMap<T, PdfLinkSpan[]>,
  from: number,
  href: string,
  backward: boolean,
): string {
  const parts: string[] = [];
  for (
    let index = from;
    index >= 0 && index < runs.length && parts.length < MAX_LINK_RUNS_READ;
    index += backward ? -1 : 1
  ) {
    const run = runs[index]!;
    const own = (spansByRun.get(run) ?? []).filter((span) => span.href === href);
    if (own.length === 0) break;
    const text = own.map((span) => run.text.slice(span.start, span.end)).join("");
    if (backward) parts.unshift(text);
    else parts.push(text);
  }
  return parts.join("");
}

/** How many more `open` than `close` the text holds. */
const countUnclosed = (text: string, open: string, close: string): number =>
  [...text].reduce((depth, character) => depth + (character === open ? 1 : character === close ? -1 : 0), 0);

/** The span the bracket at the edge of the punctuation run `runs[index]` takes from its neighbour (painted before it
 *  when `isBefore`), or `undefined`. */
function glueBracket<T extends PdfTextRun>(
  context: {
    readonly runs: readonly T[];
    readonly at: readonly (GlyphFragment | undefined)[];
    readonly links: readonly PdfLinkAnnotation[];
    readonly abstained: ReadonlySet<number>;
    readonly spansByRun: ReadonlyMap<T, PdfLinkSpan[]>;
  },
  index: number,
  isBefore: boolean,
): PdfLinkSpan | undefined {
  const { runs, at, links, abstained, spansByRun } = context;
  const run = runs[index]!;
  const neighbour = runs[isBefore ? index - 1 : index + 1];
  if (neighbour === undefined || !isOnBaseline(run, neighbour)) return undefined;
  const spans = spansByRun.get(neighbour);
  const edge = isBefore ? spans?.at(-1) : spans?.[0];
  if (edge === undefined || (isBefore ? edge.end !== neighbour.text.length : edge.start !== 0)) return undefined;
  const position = isBefore ? 0 : run.text.length - 1;
  const bracket = run.text[position]!;
  const partner = isBefore ? OPENER_OF[bracket] : CLOSER_OF[bracket];
  if (partner === undefined) return undefined;
  const linkText = readLinkText(runs, spansByRun, isBefore ? index - 1 : index + 1, edge.href, isBefore);
  const unclosed = isBefore ? countUnclosed(linkText, partner, bracket) : countUnclosed(linkText, bracket, partner);
  if ((isBefore ? unclosed : -unclosed) <= 0) return undefined;
  const glyph = at[position];
  const gapMiddle = isBefore ? (neighbour.x + neighbour.width + run.x) / 2 : (run.x + run.width + neighbour.x) / 2;
  if (glyph === undefined || !isInsideTarget(links, abstained, edge.href, gapMiddle, run.y + run.fontSize / 2))
    return undefined;
  if (!isInsideTarget(links, abstained, edge.href, glyph.x + glyph.width / 2, glyph.y + glyph.height / 2))
    return undefined;
  return { start: position, end: position + 1, href: edge.href };
}
