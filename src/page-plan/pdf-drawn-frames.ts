/** Which closed rectangles of a page are DRAWN frames around a block of text in the flow, and the blocks of a reading
 *  segment with its framed blocks (family « framed block », `./families/framed-block.ts`, the owner's decision of
 *  17/12/2026: a box drawn around a block of text is published as a one-cell table holding it).
 *  Decides: what is drawn on a box (`paintBoxes`: a shade, its inked edges), the parts of one border joined
 *  (`drawnFramesOf`), and which frame holds a block (`withDrawnFrames`). NOT here: the closed rectangles themselves
 *  (`tables/detect/pdf-table-detector.ts#boxesByPage`), frame membership and the framed table
 *  (`./pdf-framed-blocks.ts`), the boxes inside a column of two or more (`./pdf-framed-blocks.ts#renderFramedCell`).
 *  Called by: `extractor/pdf-document-signals.ts` (`paintBoxes`), `./pdf-image-anchors.ts` (`withDrawnFrames`).
 *
 *  WRITTEN LIMIT (17/12/2026): a single coloured rule at the left of a paragraph (a « callout », dgf-587c284cc386 p2 and
 *  p3: a 2.2 pt blue fill as tall as the paragraph) is no frame: it closes nothing, and a lone vertical rule beside text
 *  is also a column rule, a change bar or a timeline. The paragraph stays in the flow, every word kept.
 *  WRITTEN LIMIT (17/12/2026): on a tagged page whose reading is rewritten whole in its declared order
 *  (`../images#readTaggedPage`), a box stays in the flow. */
import type { IRBlock } from "doc-ir";
import type { ContainerBox } from "../paragraphs";
import type { PdfTextRun } from "../extractor/pdf-source";
import { renderFramedCell, splitFramed, type FramedBlocks } from "./pdf-framed-blocks";
import { FRAMED_BLOCK } from "./families/framed-block";

/** A visible mark of the page as this module reads it (`extractor/pdf-visible-marks.ts#VisibleMark`, written here in
 *  the fields read, the page plan taking no door to the marks). */
export interface PaintMark {
  readonly kind: "fill" | "stroke" | "image";
  readonly color?: string | undefined;
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** What is drawn on a closed box: the colour of the fill that covers it, and which of its edges are inked. */
export interface DrawnPaint {
  readonly shade?: string;
  /** A picture's centre stands inside the box: it frames a figure, not a block of text. */
  readonly picture?: true;
  readonly edges?: { readonly left: boolean; readonly right: boolean; readonly top: boolean; readonly bottom: boolean };
}

/** A closed rectangle of the page, with what is drawn on it when anything visible is. */
export type FrameBox = ContainerBox & { readonly drawn?: DrawnPaint };

/** Starting value to calibrate (17/12/2026), in points: how far a mark may stand from a box's edge and still draw it. The
 *  boxes are found on the strokes and fills themselves: the specimens' marks stand 0 to 0.6 pt from their box's edge;
 *  a line of text inside stands 4 pt and more from it. */
const EDGE_REACH_PT = 2;
/** Starting value to calibrate (17/12/2026), in points: the thickness of a mark that draws an edge, at most. The specimens'
 *  borders are 0 to 1 pt; a shaded box's own fill is the box's whole height. */
const MAX_EDGE_THICKNESS_PT = 3;
/** Starting value to calibrate (17/12/2026): the share of an edge's length its marks must cover. The specimens' edges are
 *  covered whole (1.0); a dashed or broken edge is not decided. */
const MIN_EDGE_COVER = 0.9;

const isNear = (first: number, second: number): boolean => Math.abs(first - second) <= EDGE_REACH_PT;

/** The marks of a page, indexed ONCE by the whole point nearest to what is looked up — a fill by its left edge, a thin
 *  mark by its centre line — so a page of a thousand boxes and as many marks does not test every pair. */
interface MarkIndex {
  readonly fillsByLeft: Map<number, PaintMark[]>;
  readonly horizontalByY: Map<number, PaintMark[]>;
  readonly verticalByX: Map<number, PaintMark[]>;
  readonly pictures: readonly PaintMark[];
}

const addTo = (map: Map<number, PaintMark[]>, key: number, mark: PaintMark): void => {
  const list = map.get(Math.round(key));
  if (list === undefined) map.set(Math.round(key), [mark]);
  else list.push(mark);
};

const indexMarks = (marks: readonly PaintMark[]): MarkIndex => {
  const index: MarkIndex = { fillsByLeft: new Map(), horizontalByY: new Map(), verticalByX: new Map(), pictures: [] };
  for (const mark of marks) {
    if (mark.kind === "image") {
      (index.pictures as PaintMark[]).push(mark);
      continue;
    }
    if (mark.kind === "fill") addTo(index.fillsByLeft, mark.xMin, mark);
    if (mark.yMax - mark.yMin <= MAX_EDGE_THICKNESS_PT) addTo(index.horizontalByY, (mark.yMin + mark.yMax) / 2, mark);
    if (mark.xMax - mark.xMin <= MAX_EDGE_THICKNESS_PT) addTo(index.verticalByX, (mark.xMin + mark.xMax) / 2, mark);
  }
  return index;
};

/** The marks indexed under every whole point within `EDGE_REACH_PT` of `at`: a fixed count of keys, never a walk from one
 *  bound to the other (17/12/2026: at 1e16 adding one to a key changed nothing, and at Infinity the bound was never
 *  reached — the page hung). A position that is no finite number draws no edge. */
export const marksNear = (map: Map<number, PaintMark[]>, at: number): PaintMark[] => {
  if (!Number.isFinite(at)) return [];
  const centre = Math.round(at);
  const found: PaintMark[] = [];
  for (let offset = -EDGE_REACH_PT; offset <= EDGE_REACH_PT; offset += 1)
    found.push(...(map.get(centre + offset) ?? []));
  return found;
};

/** The fill that covers the box edge to edge, if any. */
const findShade = (box: ContainerBox, index: MarkIndex): string | undefined =>
  marksNear(index.fillsByLeft, box.left).find(
    (mark) =>
      isNear(mark.xMin, box.left) &&
      isNear(mark.xMax, box.right) &&
      isNear(mark.yMin, box.bottom) &&
      isNear(mark.yMax, box.top),
  )?.color ?? undefined;

/** Whether thin marks along a line (`across` its position, `from`..`to` along it) cover `MIN_EDGE_COVER` of it. */
const isInked = (index: MarkIndex, horizontal: boolean, across: number, from: number, to: number): boolean => {
  let covered = 0;
  for (const mark of marksNear(horizontal ? index.horizontalByY : index.verticalByX, across)) {
    const [low, high] = horizontal ? [mark.yMin, mark.yMax] : [mark.xMin, mark.xMax];
    if (!isNear((low + high) / 2, across)) continue;
    const [start, end] = horizontal ? [mark.xMin, mark.xMax] : [mark.yMin, mark.yMax];
    covered += Math.max(0, Math.min(end, to) - Math.max(start, from));
  }
  return covered >= MIN_EDGE_COVER * (to - from);
};

/** Each closed box with what the visible marks of its page draw on it: its shade, its inked edges; nothing when neither. */
export const paintBoxes = (boxes: readonly ContainerBox[], marks: readonly PaintMark[]): FrameBox[] => {
  const index = indexMarks(marks);
  return boxes.map((box) => {
    const shade = findShade(box, index);
    const edges = {
      left: isInked(index, false, box.left, box.bottom, box.top),
      right: isInked(index, false, box.right, box.bottom, box.top),
      top: isInked(index, true, box.top, box.left, box.right),
      bottom: isInked(index, true, box.bottom, box.left, box.right),
    };
    const isEdged = Object.values(edges).some(Boolean);
    if (shade === undefined && !isEdged) return box;
    const picture = index.pictures.some(
      (mark) =>
        mark.kind === "image" &&
        (mark.xMin + mark.xMax) / 2 > box.left &&
        (mark.xMin + mark.xMax) / 2 < box.right &&
        (mark.yMin + mark.yMax) / 2 > box.bottom &&
        (mark.yMin + mark.yMax) / 2 < box.top,
    );
    const facts = { ...(shade === undefined ? {} : { shade }), ...(isEdged ? { edges } : {}) };
    return { ...box, drawn: picture ? { ...facts, picture: true } : facts };
  });
};

/** A drawn frame: its box (stacked parts joined) and what the family reads on it beside the lines it holds. */
export interface DrawnFrame {
  readonly box: ContainerBox;
  readonly shaded: boolean;
  readonly inkedEdges: number;
  readonly besideAnotherBox: boolean;
  readonly holdsPicture: boolean;
}

/** Whether `lower` continues `upper` as the next part of ONE drawn border: same sides, touching, no rule between them,
 *  same shade, or sides inked on both when unshaded. Word paints a paragraph border around several paragraphs as one
 *  box per paragraph (38-SOP p3: four parts, the top edge on the first, the bottom edge on the last). */
const continues = (upper: FrameBox, lower: FrameBox): boolean => {
  const [above, below] = [upper.drawn, lower.drawn];
  if (above === undefined || below === undefined) return false;
  if (!isNear(upper.left, lower.left) || !isNear(upper.right, lower.right) || !isNear(upper.bottom, lower.top))
    return false;
  if (above.edges?.bottom === true || below.edges?.top === true) return false;
  if (above.shade !== undefined || below.shade !== undefined) return above.shade === below.shade;
  return above.edges?.left === true && above.edges.right && below.edges?.left === true && below.edges.right;
};

/** Another box stands against a side of `box`, overlapping it in height. */
const isBesideAnother = (box: ContainerBox, boxes: readonly ContainerBox[]): boolean =>
  boxes.some(
    (other) =>
      other !== box &&
      (isNear(other.left, box.right) || isNear(other.right, box.left)) &&
      Math.min(other.top, box.top) - Math.max(other.bottom, box.bottom) > EDGE_REACH_PT,
  );

/** The drawn frames of a page: each drawn box, the stacked parts of one border joined, top to bottom. */
const joinFrames = (boxes: readonly FrameBox[]): DrawnFrame[] => {
  const drawn = boxes.filter((box) => box.drawn !== undefined).sort((first, second) => second.top - first.top);
  const chains: FrameBox[][] = [];
  for (const box of drawn) {
    const chain = chains.find((parts) => continues(parts.at(-1)!, box));
    if (chain === undefined) chains.push([box]);
    else chain.push(box);
  }
  return chains.map((parts) => {
    const [first, last] = [parts[0]!, parts.at(-1)!];
    const shade = first.drawn?.shade;
    const isShaded = shade !== undefined && parts.every((part) => part.drawn?.shade === shade);
    const sides = (side: "left" | "right"): boolean => parts.every((part) => part.drawn?.edges?.[side] === true);
    const inkedEdges = [sides("left"), sides("right"), first.drawn?.edges?.top, last.drawn?.edges?.bottom].filter(
      (edge) => edge === true,
    ).length;
    const box = { left: first.left, right: first.right, top: first.top, bottom: last.bottom };
    const besideAnotherBox = parts.some((part) => isBesideAnother(part, boxes));
    const holdsPicture = parts.some((part) => part.drawn?.picture === true);
    return { box, shaded: isShaded, inkedEdges, besideAnotherBox, holdsPicture };
  });
};

/** The drawn frames of a page (`joinFrames`), JOINED ONCE per frames array: every segment of the page asks. */
export const drawnFramesOf = ((): ((boxes: readonly FrameBox[]) => DrawnFrame[]) => {
  const memo = new WeakMap<readonly FrameBox[], DrawnFrame[]>();
  return (boxes) => {
    let frames = memo.get(boxes);
    if (frames === undefined) {
      frames = joinFrames(boxes);
      memo.set(boxes, frames);
    }
    return frames;
  };
})();

/**
 * THE BLOCKS OF A READING SEGMENT, ITS FRAMED BLOCKS AT THEIR PLACE. The lines a drawn frame holds (`splitFramed`: every
 * fragment's baseline inside, the innermost frame wins, a frame holding every line of the segment is a border) become a
 * one-cell table marked `framed`, where their first line stood, when the family « framed block » holds the frame. A page
 * that reads its frames `flat` (a page of declared zones) frames nothing.
 */
export const withDrawnFrames =
  (
    toBlocks: (segment: PdfTextRun[][]) => IRBlock[],
    {
      framed,
      frames,
    }: { readonly framed?: FramedBlocks | undefined; readonly frames?: readonly FrameBox[] | undefined },
  ) =>
  (segment: PdfTextRun[][]): IRBlock[] => {
    const drawn = framed === "flat" || frames === undefined ? [] : drawnFramesOf(frames);
    if (drawn.length === 0) return toBlocks(segment);
    const byBox = new Map(drawn.map((frame) => [frame.box, frame]));
    const held = splitFramed(segment, [...byBox.keys()]).groups.filter((group) => {
      const frame = byBox.get(group.frame)!;
      const linesHeld = group.lines.filter((line) => line.some((run) => run.text.trim() !== "")).length;
      return FRAMED_BLOCK.applies({ ...frame, linesHeld });
    });
    if (held.length === 0) return toBlocks(segment);
    return renderFramedCell(segment, toBlocks, { framed: "nested", frames: held.map((group) => group.frame) }).blocks;
  };
