/** WHAT THE EYE SEES PAINTED on a page: one box per visible mark (a fill, one side of a stroke, an image), cut to the
 *  clip in force, in default user space. The page columns read them (`layout/page-columns.ts`): a column is a white
 *  that nothing visible crosses.
 *  Decides: which painting is visible (not white, not at opacity 0, not the paper, inside its clip) and which box it
 *  shows. A stroke shows its sides, never the area it encloses.
 *  NOT here: the walk over the operators, the graphics state and the layers (`pdf-table-detector.ts#walkPage`, the one
 *  walker of a page, which calls these functions); what the boxes mean (`layout/page-columns.ts`).
 *  Written limits: the stroke COLOUR is not read by our operator decoding (only the fill colour is), so a white stroke
 *  counts as visible; a stroke's width is not added to its box; a clip is approximated by its bounding box. */

import { applyMatrix, type Matrix2D } from "../layout/geometry";
import type { PdfPathOperand } from "./pdf-ops";

export interface MarkBox {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface VisibleMark extends MarkBox {
  kind: "fill" | "stroke" | "image";
}

/** Above this share of the page, a fill is the paper (a page background), not a mark. Starting value to calibrate: the
 *  page backgrounds seen cover the whole page (1.0); the largest real panel seen, a half page. */
const BACKGROUND_SHARE = 0.8;

const FILLS = /fill|Fill/u;
const STROKES = /stroke|Stroke/u;
const WHITE = "#ffffff";

/** What a painting needs from the graphics state. `clip` is undefined when nothing clips. */
export interface MarkState {
  matrix: Matrix2D;
  clip: MarkBox | undefined;
  fillColor: string;
  fillAlpha: number;
  strokeAlpha: number;
}

const isFiniteBox = (box: MarkBox): boolean =>
  Number.isFinite(box.xMin) && Number.isFinite(box.xMax) && Number.isFinite(box.yMin) && Number.isFinite(box.yMax);

/** The part of `box` inside `clip`; `undefined` when nothing of it is inside. */
export function cutToClip(box: MarkBox, clip: MarkBox | undefined): MarkBox | undefined {
  if (!isFiniteBox(box)) return undefined;
  if (clip === undefined) return box;
  const cut = {
    xMin: Math.max(box.xMin, clip.xMin),
    xMax: Math.min(box.xMax, clip.xMax),
    yMin: Math.max(box.yMin, clip.yMin),
    yMax: Math.min(box.yMax, clip.yMax),
  };
  return cut.xMin <= cut.xMax && cut.yMin <= cut.yMax ? cut : undefined;
}

/** The box of a path through `matrix`: its `minMax` (curves included) when present, else its points. By loop, never a
 *  spread (a path of 120 000 points overflowed the argument limit once). */
export function pathBox(path: PdfPathOperand, matrix: Matrix2D): MarkBox | undefined {
  const corners =
    path.minMax?.length === 4
      ? [
          [path.minMax[0]!, path.minMax[1]!],
          [path.minMax[2]!, path.minMax[1]!],
          [path.minMax[0]!, path.minMax[3]!],
          [path.minMax[2]!, path.minMax[3]!],
        ]
      : path.subpaths.flatMap((subpath) => subpath.map((point) => [point.x, point.y]));
  let box: MarkBox | undefined;
  for (const [x, y] of corners) {
    const mapped = applyMatrix(matrix, x!, y!);
    box =
      box === undefined
        ? { xMin: mapped.x, xMax: mapped.x, yMin: mapped.y, yMax: mapped.y }
        : {
            xMin: Math.min(box.xMin, mapped.x),
            xMax: Math.max(box.xMax, mapped.x),
            yMin: Math.min(box.yMin, mapped.y),
            yMax: Math.max(box.yMax, mapped.y),
          };
  }
  return box !== undefined && isFiniteBox(box) ? box : undefined;
}

/** The clip after a clipping path (§8.5.4): the old clip narrowed to the path's box. A clip outside everything becomes
 *  an empty box at its corner, so that nothing painted after it shows. */
export function narrowClip(path: PdfPathOperand, state: MarkState): MarkBox | undefined {
  const box = pathBox(path, state.matrix);
  if (box === undefined) return state.clip;
  return cutToClip(box, state.clip) ?? { xMin: box.xMin, xMax: box.xMin - 1, yMin: box.yMin, yMax: box.yMin - 1 };
}

/** The sides of a stroked path, one thin box per straight segment, each cut to the clip. */
function strokeMarks(path: PdfPathOperand, state: MarkState): VisibleMark[] {
  const marks: VisibleMark[] = [];
  for (const subpath of path.subpaths) {
    for (let index = 1; index < subpath.length; index += 1) {
      const from = applyMatrix(state.matrix, subpath[index - 1]!.x, subpath[index - 1]!.y);
      const to = applyMatrix(state.matrix, subpath[index]!.x, subpath[index]!.y);
      const side = cutToClip(
        {
          xMin: Math.min(from.x, to.x),
          xMax: Math.max(from.x, to.x),
          yMin: Math.min(from.y, to.y),
          yMax: Math.max(from.y, to.y),
        },
        state.clip,
      );
      if (side !== undefined) marks.push({ ...side, kind: "stroke" });
    }
  }
  return marks;
}

/** The visible marks of one painted path. A fill shows its box; a stroke its sides; a path both filled and stroked shows
 *  its fill box (which holds its sides). */
export function paintedPathMarks(path: PdfPathOperand, state: MarkState, pageArea: number): VisibleMark[] {
  const paint = path.paint ?? "";
  const seenFill = FILLS.test(paint) && state.fillAlpha > 0 && state.fillColor.toLowerCase() !== WHITE;
  const seenStroke = STROKES.test(paint) && state.strokeAlpha > 0;
  if (seenFill) {
    const box = pathBox(path, state.matrix);
    const visible = box === undefined ? undefined : cutToClip(box, state.clip);
    if (visible === undefined) return [];
    const area = (visible.xMax - visible.xMin) * (visible.yMax - visible.yMin);
    if (pageArea > 0 && area > BACKGROUND_SHARE * pageArea) return [];
    return [{ ...visible, kind: "fill" }];
  }
  return seenStroke ? strokeMarks(path, state) : [];
}

/** An image is painted in the unit square through the CTM (ISO 32000-1 §8.9.4); only its part inside the clip shows. */
export function imageMark(state: MarkState): VisibleMark | undefined {
  if (state.fillAlpha <= 0) return undefined;
  const unitSquare: PdfPathOperand = { paintOperator: 0, subpaths: [], minMax: [0, 0, 1, 1] };
  const box = pathBox(unitSquare, state.matrix);
  const visible = box === undefined ? undefined : cutToClip(box, state.clip);
  return visible === undefined ? undefined : { ...visible, kind: "image" };
}
