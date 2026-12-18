/**
 * The vector figures of a PDF page, between the reader and the layout (08/12/2026): which figures a page draws
 * (`figures/vector-figures.ts`, from its runs and its visible marks), each drawn once as SVG (`figures/figure-svg.ts`),
 * which runs they take out of the page's text, and the picture each one becomes (`pdf-page-figures.ts`, an image with its
 * words as alternative text).
 *
 * NO DECLARED MARK REACHES THE LAYOUT (owner, 09/12/2026): a figure's labels are the runs that read as labels by their
 * geometry (`figures/figure-labels.ts`), never the `/Artifact` marks the reader still records for the development tools
 * (`tools/marker-truth.ts`). Guard: `declared-markers-door.test.ts`.
 *
 * NOT here: the rule that finds a figure (layout), which runs read as labels (layout), the drawing (layout), where the
 * picture lands in the page (the image placement of `pdf-image-anchors.ts`, as for any picture).
 */
import { figureLabels, proseRuns } from "./figure-labels";
import { figureSvg, figureWords, type ImageHref } from "./figure-svg";
import type { TableGrid } from "../layout";
import type { CellGrid } from "./figure-frames";
import { findVectorFigures, type Box, type FigureMark, type VectorFigure } from "./vector-figures";
import { findShapeFigures } from "./shape-figures";
import { findFramedPictures } from "./framed-pictures";
import { findCellBars } from "./cell-bars";
import { findKeyFigureBlocks } from "./key-figure-blocks";
import { overlap } from "./figure-geometry";
import type { PdfTextRun } from "../extractor/pdf-source";
import type { VisibleMark } from "../extractor/pdf-visible-marks";

/** One figure of a page, ready to place: its box, its SVG, its words in reading order, and where the runs it draws
 *  start (`originKey`): the page loop meets COPIES of the reader's runs (re-spaced, linked), which keep their origin. */
export interface PageVectorFigure {
  box: Box;
  svg: string;
  words: string;
  drawnOrigins: ReadonlySet<string>;
  /** The origins of the blank runs it takes too (a block of key figures, `./key-figure-blocks.ts`): the other readings
   *  take none. */
  drawnBlanks: ReadonlySet<string>;
  /** The resource names of the page's pictures its SVG draws with their pixels: the page publishes them no more. */
  drawnPictures: ReadonlySet<string>;
}

/** A run's origin, the key a copy of it shares. */
const originKey = (run: { x: number; y: number }): string => `${run.x.toFixed(2)}|${run.y.toFixed(2)}`;

/** A run's writing direction on the page: its text matrix's first row, made a unit vector; `undefined` when it has no
 *  length. */
function directionOf(matrix: { a: number; b: number }): { x: number; y: number } | undefined {
  const length = Math.hypot(matrix.a, matrix.b);
  return length > 0 ? { x: matrix.a / length, y: matrix.b / length } : undefined;
}

/** The figures of one page; none when the page has no visible marks kept. `imageHref`: the pixels of the page's
 *  pictures a figure draws again (`./figure-svg.ts`). `tables`: the tables the page's detector
 *  built, their outer boxes for the label rule and their lines for the shaded cells (`figures/figure-frames.ts`).
 *  `lostTexts`: the text nobody sees on its own ground (`extractor/pdf-source.ts#PdfSourcePage.lostTexts`): its black
 *  rectangle is a cell, not a bar (55-PA p31, 18/12/2026: its table came out as a picture once its hidden zeros went). */
export function pageVectorFigures(
  runs: readonly PdfTextRun[],
  marks: readonly VisibleMark[],
  page: { width: number; height: number },
  tables: readonly (Box & CellGrid)[] = [],
  imageHref?: ImageHref,
  {
    whiteFills = [],
    lostTexts = [],
  }: { whiteFills?: readonly VisibleMark[]; lostTexts?: readonly { x: number; y: number }[] } = {},
): PageVectorFigure[] {
  if (marks.length === 0) return [];
  const labels = figureLabels(runs, marks, tables, page, tables, lostTexts);
  const prose = proseRuns(runs);
  const figureRuns = runs.map((run) => ({
    text: run.text,
    x: run.x,
    y: run.y,
    width: run.width,
    fontSize: run.fontSize,
    isLabel: labels.has(run),
    prose: prose.get(run),
    isRotated: run.isRotated,
    direction: run.isRotated ? directionOf(run.matrix) : undefined,
    isBold: run.weight === "bold",
    color: run.color,
    paintedAt: run.paintedAt,
  }));
  const byLabels = findVectorFigures(figureRuns, marks, page, tables, lostTexts);
  // The reading by shapes adds the figures whose shapes carry pictures, where the reading by labels found none.
  const byShapes = findShapeFigures(figureRuns, marks, page).filter(
    (figure) => !byLabels.some((other) => overlap(other.box, figure.box) > 0),
  );
  // The reading by key figures adds the rows of pictograms with big numbers beside them, where neither found one.
  const byKeyFigures = findKeyFigureBlocks(figureRuns, marks, page).filter(
    (figure) => ![...byLabels, ...byShapes].some((other) => overlap(other.box, figure.box) > 0),
  );
  // The reading by frames adds a chart exported as one picture in its frame, its labels over it, where none found one.
  const found = [...byLabels, ...byShapes, ...byKeyFigures];
  const byFrames = findFramedPictures(figureRuns, marks, page).filter(
    (figure) => !found.some((other) => overlap(other.box, figure.box) > 0),
  );
  // The reading by cells adds the bars drawn in a table's cells, each a picture in its cell (`./cell-bars.ts`).
  const byCells = findCellBars(figureRuns, marks, tables).filter(
    (figure) => ![...found, ...byFrames].some((other) => overlap(other.box, figure.box) > 0),
  );
  return [...found, ...byFrames, ...byCells].map((figure) => ({
    box: figure.box,
    svg: figureSvg({ ...figure, marks: [...figure.marks, ...coveringWhites(figure, whiteFills)] }, imageHref),
    words: figureWords(figure),
    drawnOrigins: new Set(figure.runs.filter((run) => run.text.trim() !== "").map(originKey)),
    drawnBlanks: new Set(figure.runs.filter((run) => run.text.trim() === "").map(originKey)),
    drawnPictures: new Set(
      figure.marks.flatMap((mark) =>
        mark.kind === "image" && mark.name !== undefined && imageHref?.(mark.name) !== undefined ? [mark.name] : [],
      ),
    ),
  }));
}

/** The opaque white fills a figure's picture draws (16/12/2026): those inside its box painted after one of its marks they
 *  overlap, which they hide (18-vie-privee p7: the chart's white area over a yellow highlight). A white fill under
 *  everything hides nothing and is not drawn: the picture's ground is already white. A white fill is no mark the
 *  figure is found by (`extractor/pdf-visible-marks.ts#whiteFillMark`). */
function coveringWhites(figure: VectorFigure, whites: readonly VisibleMark[]): FigureMark[] {
  const { box } = figure;
  return whites.filter((white) => {
    const [x, y] = [(white.xMin + white.xMax) / 2, (white.yMin + white.yMax) / 2];
    if (x < box.xMin || x > box.xMax || y < box.yMin || y > box.yMax) return false;
    return figure.marks.some(
      (mark) => (mark.paintedAt ?? Infinity) < (white.paintedAt ?? -Infinity) && overlap(mark, white) > 0,
    );
  });
}

/** Is this run drawn by one of the figures, so out of the page's text? */
export function isDrawnByFigure(figures: readonly PageVectorFigure[], run: PdfTextRun): boolean {
  const isBlank = run.text.trim() === "";
  return figures.some((figure) => (isBlank ? figure.drawnBlanks : figure.drawnOrigins).has(originKey(run)));
}

/** The page's runs less those its figures draw. The same array when no figure takes any. */
export function withoutFigureRuns(
  runs: readonly PdfTextRun[],
  figures: readonly PageVectorFigure[] | undefined,
): readonly PdfTextRun[] {
  if (figures === undefined || figures.length === 0) return runs;
  return runs.filter((run) => !isDrawnByFigure(figures, run));
}

/** A run as `withoutFigureGrids` places it. */
interface PlacedRun {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The page's grids less those whose every word a figure draws: such a grid is the figure's own lines (a chart's axis
 *  and gridlines), not a table. The table stage reads its cells from the page's GLYPHS, figure labels included, so it
 *  published them a second time below the figure's picture (06-sshrcs p89, the trend chart's « 0% »).
 *  `runs` are the page's runs, `kept` the same less those its figures draw (`withoutFigureRuns`, by identity). A run is in
 *  a grid when its middle is. A grid holding no word at all, or a word no figure draws, stays as it was. The same array
 *  when no figure draws a run of the page. */
export function withoutFigureGrids<R extends { grid: TableGrid }>(
  regions: readonly R[] | undefined,
  runs: readonly PlacedRun[],
  kept: readonly PlacedRun[],
): readonly R[] | undefined {
  if (regions === undefined || runs.length === kept.length) return regions;
  const isKept = new Set(kept);
  const words = runs.filter((run) => run.text.trim() !== "");
  return regions.filter(({ grid }) => {
    const [left, right] = [Math.min(...grid.colBoundaries), Math.max(...grid.colBoundaries)];
    const [bottom, top] = [Math.min(...grid.rowBoundaries), Math.max(...grid.rowBoundaries)];
    const inside = words.filter((run) => {
      const [x, y] = [run.x + run.width / 2, run.y + run.height / 2];
      return x >= left && x <= right && y >= bottom && y <= top;
    });
    return inside.length === 0 || inside.some((run) => isKept.has(run));
  });
}

/** The tables the page's detector built (`PageTableGrid`): each one's outer box and its lines. */
export function tableBoxesOf(
  entry: { grid?: TableGrid; regions?: readonly { grid: TableGrid }[] } | undefined,
): (Box & CellGrid)[] {
  const grids = entry?.regions?.map((region) => region.grid) ?? (entry?.grid === undefined ? [] : [entry.grid]);
  return grids
    .filter((grid) => grid.colBoundaries.length > 0 && grid.rowBoundaries.length > 0)
    .map((grid) => ({
      xMin: Math.min(...grid.colBoundaries),
      xMax: Math.max(...grid.colBoundaries),
      yMin: Math.min(...grid.rowBoundaries),
      yMax: Math.max(...grid.rowBoundaries),
      colBoundaries: grid.colBoundaries,
      rowBoundaries: grid.rowBoundaries,
    }));
}
