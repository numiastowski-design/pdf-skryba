/** WHAT IS MEASURED on one group of touching marks that holds pictures: how its pictures sit on its shapes, for the
 *  families of painted shapes (`./index.ts`). Word exports a drawing's shape as a fill (its colour or its gradient), a
 *  border, and pictures over it: its shadow and its glow, each a picture whose sides lie near the shape's (05-libya p3
 *  and p4, 15/12/2026: 0.4 to 12.1 pt from them, a shadow shifted down and right); and an empty picture inside it, its
 *  text box.
 *  Decides: nothing. Called by: `./index.ts`. Pure. */

/** A mark as the picture facts read it. */
export interface PictureMark {
  readonly kind: "fill" | "stroke" | "image";
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** What is measured on ONE touch group of marks. */
export interface PictureFacts {
  /** The pictures of the group. */
  readonly pictures: number;
  /** The pictures whose four sides each lie at most `FIT_PT` from the same side of one of the group's fills: a shape's
   *  shadow, glow or text box. */
  readonly wrapping: number;
  /** The other pictures inside a fill that a picture wraps: a shape's text box. */
  readonly insideShapes: number;
}

/** How far a shadow's or a glow's side may lie from its shape's. Starting value to calibrate: 05-libya p3 and p4, 0.4 to
 *  12.1 pt (an arrow's shadow); a photograph in a frame lies inside it, which `insideShapes` and the family judge. */
const FIT_PT = 14;
/** A shape is a fill at least this long on both sides (an arrow's head is 7 pt on 05-libya p3). */
const SHAPE_PT = 4;
/** Float noise between a picture's box and the fill it holds. */
const EDGE_PT = 0.5;

const fits = (picture: PictureMark, shape: PictureMark): boolean =>
  Math.abs(picture.xMin - shape.xMin) <= FIT_PT &&
  Math.abs(picture.xMax - shape.xMax) <= FIT_PT &&
  Math.abs(picture.yMin - shape.yMin) <= FIT_PT &&
  Math.abs(picture.yMax - shape.yMax) <= FIT_PT;

const holds = (outer: PictureMark, inner: PictureMark): boolean =>
  inner.xMin >= outer.xMin - EDGE_PT &&
  inner.xMax <= outer.xMax + EDGE_PT &&
  inner.yMin >= outer.yMin - EDGE_PT &&
  inner.yMax <= outer.yMax + EDGE_PT;

/** The facts of one group. */
export function pictureFactsOf(group: readonly PictureMark[]): PictureFacts {
  const shapes = group.filter(
    (mark) => mark.kind === "fill" && mark.xMax - mark.xMin >= SHAPE_PT && mark.yMax - mark.yMin >= SHAPE_PT,
  );
  const pictures = group.filter((mark) => mark.kind === "image");
  const wrapped = new Set<PictureMark>();
  const fitting = new Set<PictureMark>();
  for (const picture of pictures) {
    const shape = shapes.find((fill) => fits(picture, fill));
    if (shape === undefined) continue;
    fitting.add(picture);
    wrapped.add(shape);
  }
  const insideShapes = pictures.filter(
    (picture) => !fitting.has(picture) && [...wrapped].some((shape) => holds(shape, picture)),
  ).length;
  return { pictures: pictures.length, wrapping: fitting.size, insideShapes };
}
