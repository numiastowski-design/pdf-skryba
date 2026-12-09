/**
 * The vector figures of a PDF page, between the reader and the layout (08/12/2026): which figures a page draws
 * (`layout/vector-figures.ts`, from its runs and its visible marks), each drawn once as SVG (`layout/figure-svg.ts`),
 * which runs they take out of the page's text, and the picture each one becomes (`pdf-page-figures.ts`, an image with its
 * words as alternative text).
 *
 * NOT here: the rule that finds a figure (layout), the drawing (layout), where the picture lands in the page (the image
 * placement of `pdf-image-anchors.ts`, as for any picture).
 */
import { figureSvg, figureWords } from "../layout/figure-svg";
import { findVectorFigures, type Box } from "../layout/vector-figures";
import type { PdfTextRun } from "./pdf-source";
import type { VisibleMark } from "./pdf-visible-marks";

/** One figure of a page, ready to place: its box, its SVG, its words in reading order. */
export interface PageVectorFigure {
  box: Box;
  svg: string;
  words: string;
}

/** The figures of one page; none when the page has no visible marks kept. */
export function pageVectorFigures(
  runs: readonly PdfTextRun[],
  marks: readonly VisibleMark[],
  page: { width: number; height: number },
): PageVectorFigure[] {
  if (marks.length === 0) return [];
  const figureRuns = runs.map((run) => ({
    text: run.text,
    x: run.x,
    y: run.y,
    width: run.width,
    fontSize: run.fontSize,
    // NO DECLARED MARK REACHES THE LAYOUT (trial of 09/12/2026, owner: geometry, style and grid only; the reader still
    // records `/Artifact` for the development tools, `tools/marker-truth.ts`). With no artifact run, no figure takes a
    // run: its labels stay page text until our own recognition replaces the mark.
    isArtifact: false,
    isRotated: run.isRotated,
    isBold: run.weight === "bold",
  }));
  return findVectorFigures(figureRuns, marks, page).map((figure) => ({
    box: figure.box,
    svg: figureSvg(figure),
    words: figureWords(figure),
  }));
}

/** Is this run drawn by one of the figures, so out of the page's text? The rule of `findVectorFigures`: an artifact run
 *  whose centre lies in the figure's box — and no run is one for the layout (see `pageVectorFigures`). */
export function isDrawnByFigure(figures: readonly PageVectorFigure[], run: PdfTextRun): boolean {
  const isArtifactForLayout = false;
  if (!isArtifactForLayout || run.text.trim() === "") return false;
  const x = run.x + run.width / 2;
  const y = run.y + 0.28 * run.fontSize;
  return figures.some(({ box }) => x >= box.xMin && x <= box.xMax && y >= box.yMin && y <= box.yMax);
}

/** The page's runs less those its figures draw. The same array when no figure takes any. */
export function withoutFigureRuns(
  runs: readonly PdfTextRun[],
  figures: readonly PageVectorFigure[] | undefined,
): readonly PdfTextRun[] {
  if (figures === undefined || figures.length === 0) return runs;
  return runs.filter((run) => !isDrawnByFigure(figures, run));
}
