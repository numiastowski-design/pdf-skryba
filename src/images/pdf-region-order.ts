/** The order a page's tables, images and prose are read in — which lines come before a region, which after, and which
 *  region a line belongs to.
 *  NOT here: what a region contains (`tables/render/pdf-table-render.ts`, `page-plan/pdf-image-anchors.ts`), nor the prose
 *  itself, which the caller passes in as a function. */

import { computeMaximum, computeMinimum } from "../util";
import type { IRBlock } from "doc-ir";
import { groupByBaseline } from "../layout";
import { isInBand } from "../layout";
import { computeImageFrontier as sharedImageFrontier } from "./image-frontier";
import type { PageRegion } from "../model";
import { withPictureRows } from "./families/picture-row";
import type { PdfTextRun } from "../extractor/pdf-source";

/** The text item nearest to `blank` along x (the leftmost on a tie); `text` is not empty. */
function nearestTextItem(blank: PdfTextRun, text: readonly PdfTextRun[]): PdfTextRun {
  const gap = (first: PdfTextRun, second: PdfTextRun): number =>
    Math.max(0, first.x - (second.x + second.width), second.x - (first.x + first.width));
  return text.reduce((best, run) =>
    gap(blank, run) < gap(blank, best) || (gap(blank, run) === gap(blank, best) && run.x < best.x) ? run : best,
  );
}

/** A SPACE ITEM IS ORDERED WITH ITS WORD. A space item may have a zero height, so its own centre sits on the baseline,
 *  half a line below its word's: an image median in between would send the words to one chunk and their spaces to
 *  another, and the line would come out glued. A blank takes the centre of the nearest text item of its visual line, the
 *  same neighbour `splitAtGutters` gives it. */
function blankCentresOf(items: readonly PdfTextRun[]): Map<PdfTextRun, number> {
  const blankCentre = new Map<PdfTextRun, number>();
  for (const line of groupVisualLines(items)) {
    const text = line.filter((run) => run.text.trim() !== "");
    if (text.length === 0) continue;
    for (const run of line) {
      if (run.text.trim() !== "") continue;
      const word = nearestTextItem(run, text);
      blankCentre.set(run, word.y + word.height / 2);
    }
  }
  return blankCentre;
}

/**
 * The one interleaving of a page, tables and images: both paths call it, so a line at the edge of an image is
 * treated the same everywhere.
 *
 * `above` never goes back up: an image whose top lies above a table's bottom would raise it, and the table's lines
 * in between would come out a second time as prose.
 *
 * A line inside a table's band is dropped, bounds included.
 *
 * FOR AN IMAGE, THE FRONTIER IS ITS MEDIAN LINE, and one rule covers the six situations:
 *
 *   text entirely above                    → before
 *   text overlapping the image's TOP        → before
 *   text LYING on the upper half            → before
 *   text LYING on the lower half            → after
 *   text overlapping the BOTTOM             → after
 *   text to the left or to the right        → by its half
 *
 * THE ONE EXCEPTION, and it is not a special case of these six: an image whose median would fall BETWEEN two lines it
 * covers passes before the whole block instead of into the middle of it (`computeImageFrontier`).
 *
 * The top edge as the frontier sent every label painted on an image behind the whole image. Neither frontier drops a
 * line: the order may be ugly, never lossy.
 *
 * What the rule does not know, and refuses to guess: a text lying on an image may be a caption, a watermark or an
 * annotation. The document does not say, so the order follows geometry alone.
 */
export function interleaveRegions(
  items: readonly PdfTextRun[],
  regionsGiven: readonly PageRegion[],
  prose: (items: PdfTextRun[]) => IRBlock[],
): IRBlock[] {
  // Pictures side by side with no text between them are one row (`./families/picture-row.ts`).
  const regions = withPictureRows(
    regionsGiven,
    items
      .filter((run) => run.text.trim() !== "")
      .map((run) => ({ x: run.x + run.width / 2, y: run.y + run.height / 2 })),
  );
  const blankCentre = blankCentresOf(items);
  const centerOf = (run: PdfTextRun): number => blankCentre.get(run) ?? run.y + run.height / 2;
  const bands = regions.filter((region) => region.consumesBand);
  const kept = items.filter((run) => !isInBand(centerOf(run), bands));
  if (regions.length === 0) return prose(kept);

  const out: IRBlock[] = [];
  // The items already handed to `prose` inside a band, so that none is published twice and none is forgotten.
  const given = new Set<PdfTextRun>();
  const give = (list: PdfTextRun[]): PdfTextRun[] => {
    for (const run of list) given.add(run);
    return list;
  };
  let above = Number.POSITIVE_INFINITY;
  // How far down an image raised to its top edge published the lines beside it (`besideRun`).
  const reachedDown = new Map<PageRegion, number>();
  const bandsInOrder = computeReadingOrder(regions);
  for (const [bandIndex, band] of bandsInOrder.entries()) {
    // Where the next band begins: the column beside a raised image stops there (`besideRun`).
    const next = bandsInOrder[bandIndex + 1];
    const nextTop = next === undefined ? Number.NEGATIVE_INFINITY : computeMaximum(next, (region) => region.top);
    let pending = kept.filter((run) => centerOf(run) < above);
    // ⚠️ PAIRING ONLY APPLIES INSIDE A BAND, and that is half of the rule. Between two stacked bands the vertical sweep
    // is already the right answer — replacing it with "nearest region" would lift a line above an image it follows, for
    // lack of width to stop it.
    //
    // PROSE ENTIRELY ABOVE A MULTI-REGION BAND BELONGS TO NONE OF ITS REGIONS. Pairing it anyway would split a
    // paragraph lying above two images between them, decided by a point of difference in their tops. Such lines are read
    // top to bottom as plain prose BEFORE the band. No threshold: the boundary is the band's highest top. Decided per
    // visual line keyed on the BASELINE, not per item centre: a space item of height 0 has its centre below its word's,
    // and keyed on centres a line straddling the band top would lose its spaces to the other side.
    // Accepted cost: these lines get their own `prose()` call, so a paragraph that starts above the band and continues
    // beside it (text wrapped around an image) comes out as two paragraphs — in the right order.
    if (band.length > 1) {
      const aboveBand = linesAbove(
        pending,
        computeMaximum(band, (region) => region.top),
      );
      out.push(...prose(pending.filter((run) => aboveBand.has(run))));
      pending = pending.filter((run) => !aboveBand.has(run));
    }
    const owner = band.length === 1 ? (): PageRegion => band[0]! : ownerByLine(pending, band);
    const frontiers = new Map<PageRegion, number>(
      band.map((region) => [
        region,
        imageFrontier(
          region,
          pending.filter((run) => owner(run) === region),
        ),
      ]),
    );
    for (const region of band) {
      const median = region.orderAt ?? region.top;
      const frontier = frontiers.get(region)!;
      const mine = pending.filter((run) => owner(run) === region);
      const before = (run: PdfTextRun): boolean =>
        region.consumesBand ? centerOf(run) > frontier : centerOf(run) >= frontier;
      out.push(...prose(give(mine.filter(before))));
      out.push(...region.blocks);
      // ⚠️ AN IMAGE RAISED TO ITS TOP EDGE PUBLISHES RIGHT AFTER ITSELF the block it stands beside — and that is not a
      // comfort, it is the only place those lines can go. The cursor below does NOT move with the frontier, only down to
      // the lines published here (see there), so nothing downstream would ever publish them.
      // Raised, it publishes in ONE reading every line it covers and the lines that go on beside it below
      // (`besideRun`): read in two calls, cut at its median, one paragraph beside it came out two (07-gba p7,
      // 15/12/2026: « … this and other » / « features were designed … »).
      if (frontier !== median) {
        const run = besideRun(
          region,
          mine.filter((item) => !before(item)),
          centerOf,
          nextTop,
        );
        out.push(...prose(give(run)));
        if (run.length > 0) reachedDown.set(region, computeMinimum(run, centerOf));
      }
    }
    // THE CURSOR GOES DOWN WITH THE WHOLE BAND. It marks what is left to publish: moving it region by region would
    // publish TWICE a line lying between two frontiers of the same band. It stays on the MEDIAN, unless a frontier was
    // raised and its image published lines below it (`besideRun`): the cursor goes down to the lowest of them.
    above = Math.min(
      above,
      ...band.map((region) =>
        region.consumesBand
          ? region.bottom
          : Math.min(region.orderAt ?? region.top, reachedDown.get(region) ?? Infinity),
      ),
    );
    // ⚠️ A LINE OF A BAND OF SEVERAL IMAGES CAN BE LEFT ON NEITHER SIDE: it lies below its own image's
    // median-or-frontier and above the cursor, which sits on the band's LOWEST median. No region published it, and
    // nothing downstream looks above the cursor. It goes out right after the band: ugly and visible rather than lost.
    out.push(...prose(pending.filter((run) => !given.has(run) && centerOf(run) >= above)));
  }
  out.push(...prose(kept.filter((run) => centerOf(run) < above)));
  return out;
}

/** The lines an image raised to its top edge publishes right after itself, among `after` (those below its frontier),
 *  top to bottom: every line down to its median, then the lines that go on BESIDE it (entirely right or left of it) —
 *  inside its height, all of them; below its bottom edge, those starting no further right than the column they continue
 *  (`SAME_LINE_PT` of slack) — up to the first that does not. No other threshold: the column beside a picture ends where
 *  a line crosses the picture's width, or, past the picture, starts inside the column, set right or indented (06-sshrcs
 *  p47, a paragraph beside an icon that runs two lines past it, then « n = 14 … » set right; 07-gba p7, a column beside
 *  a screenshot, then its caption; 49-GrandSoissons p8, a centred label « Importations (V2) / 809 m3 » beside a
 *  diagram). A label set ON the picture below its median stays where the median put it (55-PA p15, the pie's « 547 »).
 *  AND THE COLUMN STOPS WHERE THE NEXT REGION IN READING ORDER BEGINS (`nextTop`, the highest top of the next band): a
 *  table or another picture lower in that column is read in its place, and the lines below it after it (counter-review
 *  of 15/12/2026: the text under a table came out before the table; a second icon came out after all the text beside
 *  it). */
function besideRun(
  region: PageRegion,
  after: readonly PdfTextRun[],
  centerOf: (run: PdfTextRun) => number,
  nextTop: number,
): PdfTextRun[] {
  const median = region.orderAt ?? region.top;
  const box = region.box;
  const lines = groupVisualLines(after).sort((a, b) => computeMaximum(b, centerOf) - computeMaximum(a, centerOf));
  const run: PdfTextRun[] = [];
  let columnLeft = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    const lowest = computeMinimum(line, centerOf);
    if (lowest < nextTop) break;
    const text = line.filter((item) => item.text.trim() !== "");
    const left = text.length > 0 ? computeMinimum(text, (item) => item.x) : columnLeft;
    const goesOnBeside =
      box !== undefined &&
      (left >= box.xMax || computeMaximum(text, (item) => item.x + item.width) <= box.xMin) &&
      (lowest >= box.bottom || left <= columnLeft + SAME_LINE_PT);
    if (lowest < median && !goesOnBeside) break;
    run.push(...line);
    columnLeft = Math.min(columnLeft, left);
  }
  return run;
}

/**
 * AN IMAGE THAT COVERS SEVERAL LINES IS NOT INSERTED BETWEEN THEM: IT PASSES BEFORE THE BLOCK IT OVERLAPS. Its median
 * then decides nothing.
 *
 * The same rule bites in the cell path, where the case and what the rule refuses to do are written
 * (`tables/render/pdf-table-render.ts#computeImageFrontier`). It is repeated here because the two paths must not drift: a line an image covers
 * is ordered the same way whether its page renders a grid or not.
 *
 * THE TEST IS AN OVERLAP, NOT A THRESHOLD, and it adds no constant: of the lines this region is ordering, take those
 * whose whole height lies inside the image's vertical extent. If the median would put some of them before the image and
 * the others after, the image would be inserted BETWEEN two lines it covers, and its frontier becomes the box's TOP EDGE
 * instead. Cover nothing, or cover lines that all fall on the same side, and the median still decides — so a screenshot
 * keeps its place, the labels painted on it included.
 */
const imageFrontier = (region: PageRegion, mine: readonly PdfTextRun[]): number => {
  const median = region.orderAt ?? region.top;
  const box = region.box;
  // A table swallows the lines of its band, so it covers none of its own.
  if (region.consumesBand || box === undefined) return median;
  const covered = groupVisualLines(mine)
    .flatMap((line) => {
      // A blank item has height 0 and its own baseline: it carries no extent, and it follows its word anyway (see
      // `interleaveRegions`).
      const text = line.filter((run) => run.text.trim() !== "");
      if (text.length === 0) return [];
      const top = computeMaximum(text, (run) => run.y + run.height);
      const bottom = computeMinimum(text, (run) => run.y);
      const left = computeMinimum(text, (run) => run.x);
      return [{ middle: computeMaximum(text, (run) => run.y + run.height / 2), top, bottom, left }];
    })
    .filter((line) => line.bottom >= box.bottom && line.top <= box.top);
  // EVERY LINE IT COVERS ON ITS RIGHT AND ACROSS ITS MEDIAN: one row read left to right, the picture first (welcome
  // booklet p8, 14/12/2026: a logo, an arrow, the web address; the address's middle 1 pt above the logo's median sent it
  // before the logo). Lines beside it that stay in one half keep the median (`pdf-block-images.test.ts`: labels beside a
  // screenshot, the MFA guide).
  const isRowBeside = (line: { bottom: number; top: number; left: number }): boolean =>
    line.left >= box.xMax && line.bottom < median && line.top > median;
  if (covered.length > 0 && covered.every(isRowBeside)) return box.top;
  return sharedImageFrontier(median, box.top, covered);
};

/**
 * Side-by-side elements read left to right, always. Ordered on the top edge alone, two images side by side swap
 * on a few points of coordinate noise, and the link of one comes out under the label of the other.
 *
 * Two regions whose VERTICAL extents cross form a band; a band reads left to
 * right. The bands themselves read top to bottom. A region without an extent
 * (no `box`) has zero height: it never joins a band, so nothing changes for it.
 */
export const computeReadingOrder = (regions: readonly PageRegion[]): PageRegion[][] => {
  const bottomOf = (region: PageRegion): number => region.box?.bottom ?? region.top;
  const sorted = [...regions].sort((a, b) => b.top - a.top || a.xMin - b.xMin);
  const out: PageRegion[][] = [];
  let band: PageRegion[] = [];
  let bandBottom = Number.POSITIVE_INFINITY;
  const closeBand = (): void => {
    out.push([...band].sort((a, b) => a.xMin - b.xMin));
    band = [];
    bandBottom = Number.POSITIVE_INFINITY;
  };
  for (const region of sorted) {
    if (band.length > 0 && region.top < bandBottom) closeBand();
    band.push(region);
    bandBottom = Math.min(bandBottom, bottomOf(region));
  }
  if (band.length > 0) closeBand();
  return out;
};

/**
 * PAIRING IS DONE PER LINE, NEVER PER FRAGMENT. A line is made of several fragments — a link opens one — and its last
 * fragment, lying to the right, may fall inside the RIGHT image's box while the rest of the line goes to the left one: the
 * sentence would be cut in two places of the page. So the WHOLE line is measured, and all its fragments follow.
 *
 * ...EXCEPT WHERE THE LINE CROSSES A GUTTER WITH NO TEXT OVER IT. Two labels, one beside each of two images, may share a
 * baseline within a point: as one line they span both images and both go to one of them.
 *
 * The rule: a line is split only where the gap between two consecutive fragments CONTAINS THE WHOLE GUTTER — the empty x
 * interval between two side-by-side regions. Each piece is then paired on its own. No threshold: a word gap is a few
 * points, a gutter is the distance between two images, and the test is containment, not size. A sentence crossing the
 * gutter is untouched, because it has text over the gutter — each of its word gaps sits on one side of the gutter or
 * inside it, never around it. Blank fragments do not count: they neither close a gap nor form a piece, they follow the
 * nearest text fragment.
 */
const ownerByLine = (
  items: readonly PdfTextRun[],
  regions: readonly PageRegion[],
): ((it: PdfTextRun) => PageRegion) => {
  const gutters = guttersOf(regions);
  const owners = new Map<PdfTextRun, PageRegion>();
  for (const line of groupVisualLines(items)) {
    for (const piece of splitAtGutters(line, gutters)) {
      const region = nearestRegion(piece, regions);
      for (const run of piece) owners.set(run, region);
    }
  }
  return (run) => owners.get(run) ?? regions[0]!;
};

/**
 * The page's visual lines, grouped on the BASELINE by the one rule of `layout/baseline-lines.ts`. Never on the item
 * centre: a space item of height 0 has its centre below its word's, and keyed on centres a line loses its spaces to
 * another line. Space items are kept (no empty-text filter, no superscript reseating).
 */
/** The images' own copy, value unchanged, of the page's line tolerance (`lines/pdf-lines.ts#SAME_LINE_TOLERANCE`,
 *  11/12/2026: the seal audit; a default in `layout/baseline-lines.ts` moved every family at once). */
const SAME_LINE_PT = 1;
export const groupVisualLines = (items: readonly PdfTextRun[]): PdfTextRun[][] => groupByBaseline(items, SAME_LINE_PT);

/** The empty x intervals between the band's boxes, left to right. Overlapping boxes leave none. */
const guttersOf = (regions: readonly PageRegion[]): { left: number; right: number }[] => {
  const boxes = regions
    .flatMap((region) => (region.box === undefined ? [] : [region.box]))
    .sort((a, b) => a.xMin - b.xMin);
  const gutters: { left: number; right: number }[] = [];
  let reach = Number.NEGATIVE_INFINITY;
  for (const box of boxes) {
    if (reach !== Number.NEGATIVE_INFINITY && box.xMin > reach) gutters.push({ left: reach, right: box.xMin });
    reach = Math.max(reach, box.xMax);
  }
  return gutters;
};

/**
 * One visual line cut where a gap between consecutive non-blank fragments contains a
 * whole gutter (see `ownerByLine`). Each piece keeps the line's own item order.
 */
const splitAtGutters = (
  line: readonly PdfTextRun[],
  gutters: readonly { left: number; right: number }[],
): PdfTextRun[][] => {
  const isBlank = (run: PdfTextRun): boolean => run.text.trim() === "";
  const text = line.filter((run) => !isBlank(run)).sort((a, b) => a.x - b.x);
  if (gutters.length === 0 || text.length < 2) return [[...line]];
  const pieceOf = new Map<PdfTextRun, number>();
  let piece = 0;
  let reach = Number.NEGATIVE_INFINITY;
  for (const run of text) {
    if (reach !== Number.NEGATIVE_INFINITY && gutters.some((gutter) => reach <= gutter.left && run.x >= gutter.right))
      piece += 1;
    pieceOf.set(run, piece);
    reach = Math.max(reach, run.x + run.width);
  }
  if (piece === 0) return [[...line]];
  // A blank follows the nearest text fragment in x (the leftmost on a tie).
  const pieceOfBlank = (run: PdfTextRun): number => pieceOf.get(nearestTextItem(run, text))!;
  const pieces: PdfTextRun[][] = Array.from({ length: piece + 1 }, () => []);
  for (const run of line) pieces[pieceOf.get(run) ?? pieceOfBlank(run)]!.push(run);
  return pieces;
};

/**
 * The items of every visual line whose baseline lies strictly above `top`, each line
 * decided whole by its lowest baseline: a zero-height space shares its word's baseline.
 */
const linesAbove = (items: readonly PdfTextRun[], top: number): Set<PdfTextRun> => {
  const above = new Set<PdfTextRun>();
  for (const line of groupVisualLines(items))
    if (computeMinimum(line, (run) => run.y) > top) for (const run of line) above.add(run);
  return above;
};

/**
 * The region a line is nearest to, on both axes.
 *
 * This does not say the line is a caption: it only answers against which image the line is ordered, a question
 * that always has an answer. Hence no threshold: a distance ceiling would answer the other question, and an ordinary
 * sentence end lies as close to its image as a label does.
 *
 * The distance is to the box, not between centres, and it is zero when the line lies inside: a label painted on its
 * image needs no special rule, and a large image is not penalised for having its edge far from its centre.
 */
const nearestRegion = (line: readonly PdfTextRun[], regions: readonly PageRegion[]): PageRegion => {
  const x = computeMinimum(line, (run) => run.x);
  const xEnd = computeMaximum(line, (run) => run.x + run.width);
  const y = (line[0]!.y + line[0]!.height / 2 + (line[line.length - 1]!.y + line[line.length - 1]!.height / 2)) / 2;
  const distance = (region: PageRegion): number => {
    const box = region.box;
    if (box === undefined) return Number.POSITIVE_INFINITY;
    const dx = Math.max(0, box.xMin - xEnd, x - box.xMax);
    const dy = Math.max(0, box.bottom - y, y - box.top);
    return Math.hypot(dx, dy);
  };
  // On a tie, the leftmost: the band comes sorted left to right. A band where no region has a box thus gives the
  // first one.
  return regions.reduce((best, region) => (distance(region) < distance(best) ? region : best));
};
