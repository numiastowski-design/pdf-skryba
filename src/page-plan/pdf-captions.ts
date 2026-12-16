/**
 * THE CAPTION OF AN IMAGE (the owner, 06/12/2026; rule rewritten with him on 07/12/2026, drawn on `sd-2479793` p1 and
 * `sd-5832532` p1 first): which lines under an image are its caption. Decides nothing about where the image and its
 * caption go (`./pdf-image-anchors.ts#readColumnsWithImages`, its only caller). In the page plan since 11/12/2026
 * (moved from `extractor/`): its four rules are this module's own, read by no other.
 *
 * The rule, in his words: whatever differs in nothing from the text under it is no caption; a caption always stands a
 * little further from the text that follows. So:
 *   1. the caption is the run of lines right under the image that keep one face and one spacing;
 *   2. it stands further from the text after it than its own lines stand from each other;
 *   3. it differs from the text after it in one thing at least: font, size, bold or italic, spacing.
 * Nothing under it at all passes 2 and 3.
 * Accepted limit (14/12/2026): a photo inside a cell of a page read as columns gets no caption (L'Alouette p2,
 * « Erich Weider. »): its line follows the image in the same cell, in order, unlinked.
 *
 * Tried and dropped on 07/12/2026: every caption line within the image's width, 2 % aside (06/12/2026). « Video on iPhone
 * with OpenScape Mobile Client » runs 16 pt left and 41 pt right of its phone (`sd-5832532` p1) and was published alone
 * under the table. Dropped with it, on the owner's word the same day: a caption in a face apart from the page's body. The
 * sidebar under a portrait (`sd-2479793` p1) is now told apart by rule 3 — it goes on like the paragraph after it —
 * and a known gap is left open on purpose (the owner: headings are set aside for now): a body paragraph under an
 * image, followed by a heading, differs from it and stands apart, so it is taken as the image's caption. The other way
 * round too, kept as a known setback on the owner's word (07/12/2026): a bold heading right under a page-top logo
 * (`40-School-Improvement-Planning-Word365` p1, « Purpose ») differs from the paragraph after it and stands apart, so
 * it goes into the logo's cell as its caption. Since 14/12/2026 a case family says so after this rule
 * (`./families/heading-face-under-image.ts`).
 *
 * Two guards keep words where they were: a note call raised past its line stays with it (`widen`, `06-sshrcs` p8), and
 * a line that carries on the text just above it is no caption (booklet p13, an image box running under a column).
 */
import type { IRBlock } from "doc-ir";

import { computeMaximum, computeMinimum } from "../util";
import { groupItemsIntoLines } from "../lines";
import type { ImageAnchor } from "../model";
import type { PdfTextRun } from "../extractor/pdf-source";
import { isNoCaption, type CaptionFacts } from "./families";

type ToBlocks = (segment: PdfTextRun[][]) => IRBlock[];

/** How far under the image the caption's first line may start, in sizes of the line. Starting value to calibrate
 *  (06/12/2026). */
const CAPTION_GAP_SIZES = 2;
/** How far apart two lines of one caption may stand, in sizes of the line: the lines of one paragraph never stand a
 *  whole line apart. Starting value to calibrate: `sd-2479793` p1, 1.5 pt between the lines of an 8 pt caption. */
const CAPTION_LINE_GAP_SIZES = 1;
/** Two sizes this close are one. */
const SAME_SIZE_PT = 0.25;
/** Two spacings this close are one. Starting value to calibrate: measured on `sd-2479793` p1 (07/12/2026), its caption's
 *  lines stand 1.5 pt apart and 10.0 pt above the text after it; the sidebar under its portrait, 1.0 pt between lines. */
const SAME_SPACING_PT = 0.3;

interface Line {
  readonly runs: PdfTextRun[];
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

const lineOf = (runs: PdfTextRun[]): Line | undefined => {
  const ink = runs.filter((run) => run.text.trim() !== "");
  if (ink.length === 0) return undefined;
  return {
    runs,
    top: computeMaximum(ink, (run) => run.y + run.height),
    bottom: computeMinimum(ink, (run) => run.y),
    left: computeMinimum(ink, (run) => run.x),
    right: computeMaximum(ink, (run) => run.x + run.width),
  };
};

/** The lines of `runs`, highest first. */
const linesOf = (runs: readonly PdfTextRun[]): Line[] =>
  groupItemsIntoLines([...runs])
    .flatMap((runsOfLine) => lineOf(runsOfLine) ?? [])
    .sort((first, second) => second.top - first.top);

interface Face {
  readonly fontId: string | undefined;
  readonly size: number;
  readonly strong: boolean;
  readonly em: boolean;
}

/** The face of a line: its font and size by most characters, and whether every inked piece the paragraph builder reads
 *  is bold, every one italic (the builder knows the weight, a run does not). */
const faceOf = (line: Line, toBlocks: ToBlocks): Face => {
  const chars = new Map<string, { fontId: string | undefined; size: number; count: number }>();
  for (const run of line.runs) {
    const count = run.text.trim().length;
    if (count === 0) continue;
    const key = `${run.fontId ?? ""}|${String(run.fontSize)}`;
    const seen = chars.get(key) ?? { fontId: run.fontId, size: run.fontSize, count: 0 };
    chars.set(key, { ...seen, count: seen.count + count });
  }
  const main = [...chars.values()].sort((first, second) => second.count - first.count)[0];
  const inked = toBlocks([line.runs])
    .flatMap((block) => ("inlines" in block ? block.inlines : []))
    .filter((inline) => (inline.text ?? "").trim() !== "");
  const every = (mark: "strong" | "em") =>
    inked.length > 0 && inked.every((inline) => inline.marks?.includes(mark) === true);
  return { fontId: main?.fontId, size: main?.size ?? 0, strong: every("strong"), em: every("em") };
};

const isSameFace = (first: Face, second: Face): boolean =>
  first.fontId === second.fontId &&
  Math.abs(first.size - second.size) <= SAME_SIZE_PT &&
  first.strong === second.strong &&
  first.em === second.em;

/** The pieces of a caption line that lie past the image's edges, same font and same height, close enough to be its next
 *  word: a caption wider than its image keeps all its words. A piece of another font (the next column's body) stays out. */
const widen = (line: Line, items: readonly PdfTextRun[], taken: ReadonlySet<PdfTextRun>): PdfTextRun[] => {
  const runs = [...line.runs];
  const fonts = new Set(runs.map((run) => run.fontId));
  const baseline = line.bottom;
  // Half the LINE's size, not the piece's: a note call 7 pt beside an 11 pt line stands 3.9 pt above it (`06-sshrcs` p8).
  const reach = computeMaximum(runs, (run) => run.fontSize) / 2;
  const own = new Set(runs);
  const others = items.filter(
    (run) =>
      !taken.has(run) &&
      !own.has(run) &&
      run.text.trim() !== "" &&
      fonts.has(run.fontId) &&
      Math.abs(run.y - baseline) <= reach,
  );
  // Sweeps instead of one search per added run: rightwards by left edge, leftwards by right edge, again until neither
  // adds a run (07/12/2026 review: one run per glyph made the search-per-run cubic, 5.8 s for 72 000 runs).
  const rightwards = [...others].sort((first, second) => first.x - second.x);
  const leftwards = [...others].sort((first, second) => second.x + second.width - (first.x + first.width));
  let left = computeMinimum(runs, (run) => run.x);
  let right = computeMaximum(runs, (run) => run.x + run.width);
  const reaches = (run: PdfTextRun): boolean =>
    !own.has(run) && run.x - right <= run.fontSize && left - (run.x + run.width) <= run.fontSize;
  const take = (run: PdfTextRun): boolean => {
    if (!reaches(run)) return false;
    own.add(run);
    runs.push(run);
    left = Math.min(left, run.x);
    right = Math.max(right, run.x + run.width);
    return true;
  };
  for (let grew = true; grew;) {
    grew = false;
    for (const run of rightwards) grew = take(run) || grew;
    for (const run of leftwards) grew = take(run) || grew;
  }
  return runs.sort((first, second) => first.x - second.x);
};

/** The spacing between two lines, upper first. */
const spacing = (upper: Line, lower: Line): number => upper.bottom - lower.top;

/** The caption of one image, or `[]`. `floor`: no caption line stands below the top of the next image under this one. */
export const findCaption = (
  anchor: ImageAnchor,
  items: readonly PdfTextRun[],
  floor: number,
  toBlocks: ToBlocks,
): PdfTextRun[][] => {
  if (anchor.bottom === undefined || anchor.xMax === undefined) return [];
  const [bottom, xMin, xMax] = [anchor.bottom, anchor.xMin, anchor.xMax];
  // Every fragment under the image that meets its width. A fragment that starts past the image's edge is the next
  // column's, on the same height (`sd-2479793` p1: the right column 4 pt past the photo).
  const under = linesOf(
    items.filter(
      (run) =>
        run.text.trim() !== "" &&
        run.y >= floor &&
        run.y + run.height <= bottom + run.fontSize &&
        run.x < xMax &&
        run.x + run.width > xMin,
    ),
  );
  // 1. The run of lines right under the image that keep one face and one spacing.
  const group: Line[] = [];
  let face: Face | undefined;
  let gap: number | undefined;
  for (const line of under) {
    const size = computeMaximum(line.runs, (run) => run.fontSize);
    const above = group.at(-1);
    const step = above === undefined ? bottom - line.top : spacing(above, line);
    if (step > (above === undefined ? CAPTION_GAP_SIZES : CAPTION_LINE_GAP_SIZES) * size) break;
    const lineFace = faceOf(line, toBlocks);
    if (face !== undefined && !isSameFace(face, lineFace)) break;
    if (above !== undefined && gap !== undefined && Math.abs(step - gap) > SAME_SPACING_PT) break;
    if (above !== undefined) gap = step;
    face = lineFace;
    group.push(line);
  }
  if (face === undefined) return [];
  const taken = new Set(group.flatMap((line) => line.runs));
  const caption = group.map((line) => widen(line, items, taken));
  for (const run of caption.flat()) taken.add(run);
  // A line that carries on the text just above it is that text's, not a caption: an image whose box runs under a
  // column (booklet p13, « Moyens de Communication Interne: » beside the photo's bottom edge, « Le chat via Google
  // drive » 2 pt under it).
  const first = lineOf(caption[0]!)!;
  const firstSize = computeMaximum(first.runs, (run) => run.fontSize);
  const carriesOn = items.some(
    (run) =>
      !taken.has(run) &&
      run.text.trim() !== "" &&
      run.y >= first.top &&
      run.y - first.top <= CAPTION_LINE_GAP_SIZES * firstSize &&
      run.x < first.right &&
      run.x + run.width > first.left,
  );
  if (carriesOn) return [];
  // The text after it: the lines under it that meet its width.
  const last = group.at(-1)!;
  const left = computeMinimum(caption.flat(), (run) => run.x);
  const right = computeMaximum(caption.flat(), (run) => run.x + run.width);
  const after = linesOf(
    items.filter(
      (run) =>
        !taken.has(run) &&
        run.text.trim() !== "" &&
        run.y + run.height <= last.bottom + run.fontSize / 2 &&
        run.x < right &&
        run.x + run.width > left,
    ),
  );
  const [next, nextButOne] = after;
  if (next === undefined) return caption;
  const nextGap = nextButOne === undefined ? undefined : spacing(next, nextButOne);
  // 2. Further from the text after it than its own lines from each other (or the text after it from its own next line).
  const own = gap ?? nextGap;
  if (own !== undefined && spacing(last, next) <= own + SAME_SPACING_PT) return [];
  // 3. Different from the text after it in one thing at least.
  const sameSpacing = gap === undefined || nextGap === undefined || Math.abs(gap - nextGap) <= SAME_SPACING_PT;
  if (isSameFace(face, faceOf(next, toBlocks)) && sameSpacing) return [];
  return caption;
};

/** The top edge of the nearest image UNDER `anchor` that shares part of its width — where its caption must stop;
 *  `-Infinity` when there is none. */
const findNextImageTop = (anchor: ImageAnchor, anchors: readonly ImageAnchor[]): number => {
  if (anchor.bottom === undefined || anchor.xMax === undefined) return Number.NEGATIVE_INFINITY;
  let floor = Number.NEGATIVE_INFINITY;
  for (const other of anchors) {
    if (other === anchor || other.xMax === undefined || other.top > anchor.bottom) continue;
    if (other.xMin < anchor.xMax && other.xMax > anchor.xMin && other.top > floor) floor = other.top;
  }
  return floor;
};

/** Whether `line` stands right under one of `anchors`, where a caption would: its own face is no heading's. */
const isUnderAnImage = (line: Line, anchors: readonly ImageAnchor[]): boolean => {
  const size = computeMaximum(line.runs, (run) => run.fontSize);
  return anchors.some(
    (anchor) =>
      anchor.bottom !== undefined &&
      anchor.xMax !== undefined &&
      line.top <= anchor.bottom + size &&
      anchor.bottom - line.top <= CAPTION_GAP_SIZES * size &&
      line.left < anchor.xMax &&
      line.right > anchor.xMin,
  );
};

/** The body size of each page's runs, measured once per page, not once per caption (review of 16/12/2026). */
const bodySizes = new WeakMap<readonly PdfTextRun[], number>();

/** The page's body size: the size of most characters. */
const bodySizeOf = (items: readonly PdfTextRun[]): number => {
  const known = bodySizes.get(items);
  if (known !== undefined) return known;
  const chars = new Map<number, number>();
  for (const run of items) chars.set(run.fontSize, (chars.get(run.fontSize) ?? 0) + run.text.trim().length);
  const size = [...chars].sort((first, second) => second[1] - first[1])[0]?.[0] ?? 0;
  bodySizes.set(items, size);
  return size;
};

/** The facts a caption family is written in (`./families/index.ts#CaptionFacts`), measured on one caption of `anchor`. */
export const captionFactsOf = (
  caption: readonly PdfTextRun[][],
  items: readonly PdfTextRun[],
  anchors: readonly ImageAnchor[],
  toBlocks: ToBlocks,
  anchor: ImageAnchor,
): CaptionFacts => {
  const line = lineOf(caption.flat());
  const face = line === undefined ? undefined : faceOf(line, toBlocks);
  const own = new Set(caption.flat());
  const fonts = new Set(caption.flat().map((run) => run.fontId));
  const sameFaceLinesElsewhere =
    face === undefined
      ? 0
      : linesOf(items.filter((run) => !own.has(run) && fonts.has(run.fontId))).filter(
          (other) => !isUnderAnImage(other, anchors) && isSameFace(face, faceOf(other, toBlocks)),
        ).length;
  const first = lineOf(caption[0] ?? []);
  const size = first === undefined ? 0 : computeMaximum(first.runs, (run) => run.fontSize);
  const blocks = toBlocks(caption.map((runs) => [...runs]));
  return {
    lines: caption.length,
    strong: face?.strong ?? false,
    sameFaceLinesElsewhere,
    gapSizes: first === undefined || anchor.bottom === undefined || size === 0 ? 0 : (anchor.bottom - first.top) / size,
    aboveBody: size - bodySizeOf(items) > SAME_SIZE_PT,
    readAsHeading: blocks.length > 0 && blocks.every((block) => block.kind === "heading"),
  };
};

/** The caption of each image of `captioned`, and the runs no caption claimed (`rest`). `anchors`: every image of the
 *  page, where a caption must stop. */
export function findCaptions(
  items: readonly PdfTextRun[],
  anchors: readonly ImageAnchor[],
  captioned: readonly ImageAnchor[],
  toBlocks: ToBlocks,
): { captions: Map<ImageAnchor, PdfTextRun[][]>; rest: PdfTextRun[] } {
  // Highest image first, so that a fragment claimed by one caption is not offered to the next: it belongs to ONE caption.
  const claimed = new Set<PdfTextRun>();
  const captions = new Map<ImageAnchor, PdfTextRun[][]>();
  for (const anchor of [...captioned].sort((first, second) => second.top - first.top)) {
    const own = findCaption(
      anchor,
      items.filter((run) => !claimed.has(run)),
      findNextImageTop(anchor, anchors),
      toBlocks,
    );
    if (own.length === 0 || isNoCaption(captionFactsOf(own, items, anchors, toBlocks, anchor))) continue;
    for (const run of own.flat()) claimed.add(run);
    captions.set(anchor, own);
  }
  return { captions, rest: items.filter((run) => !claimed.has(run)) };
}

/** THE CAPTION IS ONE PARAGRAPH: a size change inside its lines — a book title in italics a little larger than the
 *  caption's body — splits nothing. Paragraphs only: a caption the builder read otherwise (a heading, a list) is left as
 *  it came. */
export const mergeCaption = (blocks: readonly IRBlock[]): IRBlock[] => {
  const paragraphs = blocks.filter(
    (block): block is Extract<IRBlock, { kind: "paragraph" }> => block.kind === "paragraph",
  );
  if (paragraphs.length < 2 || paragraphs.length !== blocks.length) return [...blocks];
  // The joining space goes on the piece before, as the paragraph builder does between two lines: a sentence read
  // across the join stays one string.
  const inlines = paragraphs[0]!.inlines.map((inline) => ({ ...inline }));
  for (const paragraph of paragraphs.slice(1)) {
    const last = inlines[inlines.length - 1];
    if (last !== undefined && last.image === undefined && last.marks === undefined) last.text += " ";
    else inlines.push({ text: " " });
    inlines.push(...paragraph.inlines);
  }
  return [{ ...paragraphs[0]!, inlines }];
};
