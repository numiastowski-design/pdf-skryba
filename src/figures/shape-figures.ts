/**
 * THE READING BY SHAPES (15/12/2026): the figures whose shapes carry pictures, which the reading by labels
 * (`./vector-figures.ts`) refuses (« picture »). Word exports a drawing's shapes with their shadows and glows as
 * pictures (05-libya p3: « Figure 1: Concept of Organization Theory »); its words sit inside its shapes, not around
 * them as a chart's labels do, and the page's foot may cut it, so the reading by labels never finds it.
 *
 * A group of marks that touch (`TOUCH_PT`), pictures included, is a candidate when a family of painted shapes holds it
 * (`./families/`, its facts `./families/picture-facts.ts`). It draws every run whose centre lies in its box, but the
 * runs painted before its first mark: the drawing covers them, they are the page's (05-libya p3: the page number under
 * the drawing's frame; p4: a caption half under a shape) and stay as text.
 *
 * Abstentions (today's output stays): a rotated run; prose (`PROSE_WORDS` words, or a
 * run `./figure-labels.ts#proseRuns` reads as a paragraph's); a mark whose curve was lost, or a fill too large to keep
 * its shapes; a box over `BACKGROUND_SHARE` of the page; past `MAX_REGION_MARKS` marks on the page; a picture past
 * `MAX_FIGURE_PATHS` paths or `MAX_FIGURE_POINTS` points; a group without words.
 * Drawn by `./figure-svg.ts`, its pictures with their own pixels. Pure.
 */
import { pictureFactsOf, pictureFamilyOf } from "./families";
import { area, centreIn, groupsOf, runBox, union, type Box } from "./figure-geometry";
import { MAX_FIGURE_POINTS, type FigureMark, type FigureRun, type VectorFigure } from "./vector-figures";

/** Marks closer than this touch: the reading by labels' value (`./vector-figures.ts`). */
const TOUCH_PT = 6;
/** A mark wider than this share of the page is its background or a band, no shape of a figure (as `./vector-figures.ts`). */
const PAGE_WIDTH_SHARE = 0.9;
/** Above this share of the page, a box is the page itself (as `./vector-figures.ts`). */
const BACKGROUND_SHARE = 0.8;
/** A run of this many words or more is prose (as `./vector-figures.ts`). */
const PROSE_WORDS = 12;
/** Bounds against a hostile page (as `./vector-figures.ts`): the grouping compares every pair of marks. */
const MAX_REGION_MARKS = 2_000;
const MAX_FIGURE_PATHS = 2_000;
/** A page with fewer pictures holds no group a family takes (`./families/painted-shapes.ts`: two at least). */
const MIN_PICTURES = 2;

const isUndrawable = (mark: FigureMark): boolean =>
  mark.isCurved === true || (mark.kind === "fill" && mark.shapes === undefined);

const isProse = (run: FigureRun): boolean =>
  run.prose !== undefined || run.text.trim().split(/\s+/u).length >= PROSE_WORDS;

/** The points a figure's picture draws (as `./vector-figures.ts#pointsOf`). */
function pointsOf(marks: readonly FigureMark[]): number {
  let points = 0;
  for (const mark of marks) {
    points += mark.line === undefined ? 0 : 2;
    for (const shape of mark.shapes ?? []) points += shape.length;
  }
  return points;
}

/** The runs a group draws, or `undefined` when one of them is rotated or reads as prose. */
function groupRuns<R extends FigureRun>(runs: readonly R[], group: readonly FigureMark[], box: Box): R[] | undefined {
  const firstPaint = group.reduce((first, mark) => Math.min(first, mark.paintedAt ?? first), Number.POSITIVE_INFINITY);
  const isUnder = (run: R): boolean => run.paintedAt !== undefined && run.paintedAt < firstPaint;
  const drawn = runs.filter((run) => centreIn(runBox(run), box) && !isUnder(run));
  if (drawn.some((run) => run.isRotated || isProse(run))) return undefined;
  return drawn;
}

/** The figures of one page whose shapes carry pictures, in no order. Every run whose centre lies in a figure is drawn
 *  by it. */
export function findShapeFigures<R extends FigureRun>(
  runs: readonly R[],
  marks: readonly FigureMark[],
  page: { width: number; height: number },
): VectorFigure<R>[] {
  if (marks.filter((mark) => mark.kind === "image").length < MIN_PICTURES) return [];
  const drawable = marks.filter((mark) => mark.xMax - mark.xMin <= PAGE_WIDTH_SHARE * page.width);
  if (drawable.length > MAX_REGION_MARKS) return [];
  const inked = runs.filter((run) => run.text.trim() !== "");
  const pageArea = page.width * page.height;
  const figures: VectorFigure<R>[] = [];
  for (const group of groupsOf(drawable, (mark) => mark, TOUCH_PT)) {
    if (pictureFamilyOf(pictureFactsOf(group)) === undefined) continue;
    const box = union(group);
    if (area(box) > BACKGROUND_SHARE * pageArea || group.some(isUndrawable)) continue;
    if (group.length > MAX_FIGURE_PATHS || pointsOf(group) > MAX_FIGURE_POINTS) continue;
    const drawn = groupRuns(inked, group, box);
    if (drawn === undefined || drawn.length === 0) continue;
    figures.push({ box, runs: drawn, marks: group, frames: [] });
  }
  return figures;
}
