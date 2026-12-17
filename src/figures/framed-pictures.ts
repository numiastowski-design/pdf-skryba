/**
 * THE READING BY FRAMES OF PICTURES (17/12/2026): a chart exported as ONE picture inside its closed frame, its data
 * labels, title and legend left as text over and around it (55-PA p15 and p17, Word's 3-D pies). The reading by labels
 * refuses any figure holding a picture (« picture »), the reading by shapes wants two pictures on shapes; so the picture
 * was published alone and its labels came out as loose paragraphs.
 *
 * A closed frame (`./figure-frames.ts#closedFrames`) is a candidate when a family of framed pictures holds its facts
 * (`./families/framed-pictures.ts`). It draws every mark and every run whose centre lies in it, the picture with its own
 * pixels (`./figure-svg.ts`).
 *
 * Abstentions (today's output stays): a frame over `BACKGROUND_SHARE` of the page; a mark whose curve was lost, or a fill
 * too large to keep its shapes; past `MAX_REGION_MARKS` marks on the page, `MAX_FIGURE_PATHS` paths or
 * `MAX_FIGURE_POINTS` points in the figure. Pure.
 */
import { framedPictureFamilyOf } from "./families";
import { closedFrames } from "./figure-frames";
import { area, centreIn, runBox, type Box } from "./figure-geometry";
import { MAX_FIGURE_POINTS, type FigureMark, type FigureRun, type VectorFigure } from "./vector-figures";

/** Above this share of the page, a box is the page itself (as `./vector-figures.ts`). */
const BACKGROUND_SHARE = 0.8;
/** A run of this many words or more is prose (as `./vector-figures.ts`). */
const PROSE_WORDS = 12;
/** Bounds against a hostile page (as `./shape-figures.ts`). */
const MAX_REGION_MARKS = 2_000;
const MAX_FIGURE_PATHS = 2_000;

const isUndrawable = (mark: FigureMark): boolean =>
  mark.isCurved === true || (mark.kind === "fill" && mark.shapes === undefined);

const isNotLabel = (run: FigureRun): boolean =>
  run.isRotated || run.prose !== undefined || run.text.trim().split(/\s+/u).length >= PROSE_WORDS;

/** Does the run's box lie within one em of the picture's box? */
const isOnPicture = (run: FigureRun, picture: Box): boolean => {
  const box = runBox(run);
  const em = run.fontSize;
  return (
    box.xMin >= picture.xMin - em &&
    box.xMax <= picture.xMax + em &&
    box.yMin >= picture.yMin - em &&
    box.yMax <= picture.yMax + em
  );
};

/** The points a figure's picture draws (as `./vector-figures.ts#pointsOf`). */
function pointsOf(marks: readonly FigureMark[]): number {
  let points = 0;
  for (const mark of marks) {
    points += mark.line === undefined ? 0 : 2;
    for (const shape of mark.shapes ?? []) points += shape.length;
  }
  return points;
}

/** The figures of one page that are a picture chart in its frame, in no order. */
export function findFramedPictures<R extends FigureRun>(
  runs: readonly R[],
  marks: readonly FigureMark[],
  page: { width: number; height: number },
): VectorFigure<R>[] {
  if (!marks.some((mark) => mark.kind === "image") || marks.length > MAX_REGION_MARKS) return [];
  const inked = runs.filter((run) => run.text.trim() !== "");
  const figures: VectorFigure<R>[] = [];
  // The largest frame first: a frame nested in a figure already found is that figure's (a chart's area in its border).
  for (const frame of closedFrames(marks).sort((a, b) => area(b) - area(a))) {
    if (area(frame) > BACKGROUND_SHARE * page.width * page.height) continue;
    const drawn = marks.filter((mark) => centreIn(mark, frame));
    const pictures = drawn.filter((mark) => mark.kind === "image");
    const words = inked.filter((run) => centreIn(runBox(run), frame));
    const picture = pictures[0];
    if (picture === undefined) continue;
    const facts = {
      pictures: pictures.length,
      onPicture: words.filter((run) => isOnPicture(run, picture)).length,
      notLabels: words.filter(isNotLabel).length,
    };
    if (framedPictureFamilyOf(facts) === undefined || drawn.some(isUndrawable)) continue;
    if (drawn.length > MAX_FIGURE_PATHS || pointsOf(drawn) > MAX_FIGURE_POINTS) continue;
    if (figures.some((figure) => centreIn(frame, figure.box))) continue;
    figures.push({ box: frame, runs: words, marks: drawn, frames: [frame] });
  }
  return figures;
}
