/** Which lines of a PDF column stand inside a closed rectangle DRAWN on the page (a boxed masthead, a « Register here »
 *  box), and how the reader publishes them: flat in their cell, nested at their place, or below the column table
 *  (`FramedBlocks`). Decides frame membership and the split of a band into framed groups and the lines between them.
 *  NOT here: the rectangles themselves (`tables/detect/pdf-table-detector.ts`, `boxesByPage`), nor what the groups become
 *  (`./pdf-image-anchors.ts#rowBlocks`).
 *  In the page plan since 11/12/2026 (moved from `extractor/`): `splitFramed` is read by `./pdf-image-anchors.ts` alone,
 *  so `MAX_FRAME_OVERHANG_PT` is this module's own; the option's type is given out through the entry for the
 *  extraction's options (`extractor/pdf.ts`); its default (`DEFAULT_FRAMED_BLOCKS`) is applied by
 *  `./pdf-image-anchors.ts` and never leaves the module (11/12/2026). */

import type { ContainerBox } from "../paragraphs";
import type { PdfTextRun } from "../extractor/pdf-source";

/**
 * HOW THE BOXED BLOCKS OF A COLUMN ARE PUBLISHED. A newsletter page carries a masthead, a membership box, practical
 * information and a turned postal banner, each drawn as a closed rectangle inside its column.
 *   - `flat`: the lines of a frame read in the flow of their cell;
 *   - `nested`: each frame is a one-cell table (`framed: true`, `lib/ir.ts`) at its place inside the cell;
 *   - `below`: the frames leave the cell and follow the column table as one-cell tables, in reading order.
 * The choice is made by switching the default here, nothing more.
 * ⚠️ `nested`, measured on a published page: the publisher's wiki stores a table nested in a cell in a form its search
 * does not index. `below` is stored native. `below` is the default.
 */
export type FramedBlocks = "flat" | "nested" | "below";

/** The default: `below` (see above). */
export const DEFAULT_FRAMED_BLOCKS: FramedBlocks = "below";

/**
 * HOW FAR A FRAGMENT MAY STEP OUT OF A FRAME AND STILL BELONG TO IT, in points, on each edge. Starting value to
 * calibrate. Measured on the five frames of one newsletter page: the inked lines of a frame sit 2 pt or more inside
 * its edges; the nearest line OUTSIDE a frame is a neighbouring column, 15 pt and more away. Nothing between 2 and 15:
 * the value sits at the inner edge of the measured population, so a frame drawn tight on its text still holds it.
 */
export const MAX_FRAME_OVERHANG_PT = 2;

/** A group of lines that stand in one frame, placed at the index of their first line in the band. */
export interface FramedGroup {
  frame: ContainerBox;
  /** Index in the band of the first line of the group: where the group is published in `nested`. */
  at: number;
  lines: PdfTextRun[][];
}

/** A band split: the lines no frame holds, in order, each with its index; and the groups, in order of their first line. */
export interface FramedSplit {
  rest: { at: number; line: PdfTextRun[] }[];
  groups: FramedGroup[];
}

/** The two ends of a fragment's BASELINE: from its origin, `width` along its writing direction. A turned run (`isRotated`,
 *  `pdf-source.ts`) runs along `matrix` (a, b); its `width`/`height` box describes nothing of its extent. The baseline
 *  is what decides membership: the glyphs' ascent may poke out of a frame drawn tight on the text (a large turned
 *  banner whose full-height box reaches past the frame while its baseline stands inside). */
const computeBaseline = (run: PdfTextRun): [{ x: number; y: number }, { x: number; y: number }] => {
  const start = { x: run.x, y: run.y };
  if (!run.isRotated) return [start, { x: run.x + run.width, y: run.y }];
  const directionLength = Math.hypot(run.matrix.a, run.matrix.b);
  if (directionLength === 0) return [start, start];
  return [
    start,
    {
      x: run.x + (run.width * run.matrix.a) / directionLength,
      y: run.y + (run.width * run.matrix.b) / directionLength,
    },
  ];
};

/** The box of every baseline end of a line's inked fragments, computed ONCE per line; `undefined` for a line of blanks only,
 *  which is nowhere. Every end inside a rectangle is the same as this box inside it. */
interface LineBox {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** The smallest box holding both; either may be absent. */
const joinBoxes = (first: LineBox | undefined, second: LineBox | undefined): LineBox | undefined => {
  if (first === undefined || second === undefined) return first ?? second;
  return {
    xMin: Math.min(first.xMin, second.xMin),
    xMax: Math.max(first.xMax, second.xMax),
    yMin: Math.min(first.yMin, second.yMin),
    yMax: Math.max(first.yMax, second.yMax),
  };
};

/** The box of a line's baseline ends (`LineBox`). */
const computeLineBox = (line: readonly PdfTextRun[]): LineBox | undefined => {
  let box: LineBox | undefined;
  for (const run of line.filter((fragment) => fragment.text.trim() !== "")) {
    for (const end of computeBaseline(run))
      box = joinBoxes(box, { xMin: end.x, xMax: end.x, yMin: end.y, yMax: end.y });
  }
  return box;
};

/** Every inked fragment's baseline inside the frame, each edge widened by `MAX_FRAME_OVERHANG_PT`. */
const isBoxInside = (box: LineBox, frame: ContainerBox): boolean => {
  const overhang = MAX_FRAME_OVERHANG_PT;
  return (
    box.xMin >= frame.left - overhang &&
    box.xMax <= frame.right + overhang &&
    box.yMin >= frame.bottom - overhang &&
    box.yMax <= frame.top + overhang
  );
};

/** Whether the frame, each edge widened by `MAX_FRAME_OVERHANG_PT`, meets the band's ink box. */
const isReaching = (frame: ContainerBox, reach: LineBox): boolean => {
  const overhang = MAX_FRAME_OVERHANG_PT;
  return (
    frame.right + overhang >= reach.xMin &&
    frame.left - overhang <= reach.xMax &&
    frame.top + overhang >= reach.yMin &&
    frame.bottom - overhang <= reach.yMax
  );
};

/** The frames of a page by growing area, SORTED ONCE per frames array (one page calls `splitFramed` for each of its bands). */
const sortByArea = ((): ((frames: readonly ContainerBox[]) => ContainerBox[]) => {
  const memo = new WeakMap<readonly ContainerBox[], ContainerBox[]>();
  return (frames) => {
    let sorted = memo.get(frames);
    if (sorted === undefined) {
      sorted = [...frames].sort(
        (first, second) =>
          (first.right - first.left) * (first.top - first.bottom) -
          (second.right - second.left) * (second.top - second.bottom),
      );
      memo.set(frames, sorted);
    }
    return sorted;
  };
})();

/**
 * THE LINES OF A BAND BY THE FRAME THAT HOLDS THEM. A line belongs to a frame when ALL its inked fragments fall in the
 * rectangle (`MAX_FRAME_OVERHANG_PT`); a line split between two frames, or half out, stays in the flow. The innermost frame
 * wins when several hold the line (a box drawn inside a box). ONE group per frame: a frame's lines are gathered even when
 * another frame's lines interleave with them in the band (the turned banner stands BESIDE the masthead in the same band,
 * so their lines alternate by height) — the group is published where its first line is.
 *
 * WRITTEN GUARD — A PAGE BORDER IS NOT A FRAME: a rectangle that holds EVERY inked line of the band is the border of the
 * column or of the page, and it frames nothing. A rectangle that holds no line of the band is not a frame of this band.
 */
export const splitFramed = (lines: readonly PdfTextRun[][], frames: readonly ContainerBox[]): FramedSplit => {
  const boxes = lines.map(computeLineBox);
  const inkedCount = boxes.filter((box) => box !== undefined).length;
  // A frame that does not reach the band's own ink holds none of its lines: left out before any line is tested.
  const reach = boxes.reduce<LineBox | undefined>(joinBoxes, undefined);
  const candidates = sortByArea(frames).filter((frame) => reach !== undefined && isReaching(frame, reach));
  const owners = boxes.map((box) =>
    box === undefined ? undefined : candidates.find((frame) => isBoxInside(box, frame)),
  );
  const borders = new Set(
    candidates.filter((frame) => inkedCount > 0 && owners.filter((owner) => owner === frame).length === inkedCount),
  );
  const groups: FramedGroup[] = [];
  const rest: FramedSplit["rest"] = [];
  lines.forEach((line, at) => {
    const owner = owners[at];
    if (owner === undefined || borders.has(owner)) {
      rest.push({ at, line: [...line] });
      return;
    }
    const group = groups.find((candidate) => candidate.frame === owner);
    if (group === undefined) groups.push({ frame: owner, at, lines: [[...line]] });
    else group.lines.push([...line]);
  });
  return { rest, groups };
};
