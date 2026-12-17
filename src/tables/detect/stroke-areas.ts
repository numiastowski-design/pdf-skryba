/** A STROKE AS WIDE AS A CELL PAINTS AN AREA. A stroked segment reaches the detector as its centre line, with its
 *  width as thickness (`./page-walk.ts#pathThickness`): right for a rule, wrong for a band. Some producers shade a cell
 *  with one stroke as wide as the cell (`47-GrandSoissons` pp. 29-40, 17/12/2026: header and Total cells painted by
 *  vertical strokes 70.5 to 212.2 pt wide, rules at 0.2 pt). Their centre lines fall in the middle of the cells: once
 *  the header's and the Total's strokes stood at one abscissa, they united into a vertical across the table and became
 *  column boundaries cutting the header words, and the table was refused. Read as the edges of the area it paints, like
 *  a fill of that area (`subpathsToSegments` gives a filled rectangle its four edges, its smallest side as thickness),
 *  such a stroke's sides fall on the cell's rules.
 *  Only a stroke as wide as a cell (`MIN_AREA_STROKE_PT`), axis-aligned and of some length: a slanted one paints no box,
 *  and a dot no edge. TRIED AND SET ASIDE: the grid's own line between a rule and a fill
 *  (`./vector-grid.ts#MAX_SEPARATOR_THICKNESS`, 2 pt): the 2.25 pt legend samples of 28 chart pages became closed
 *  boxes, and a picture beside a paragraph lost its column (06-sshrcs p38, p49).
 *  The line caps are not read: the area is the stroke's length times its width (butt caps, the default, §8.4.3.3).
 *  Called by: `./page-walk.ts`. */
import { classifyLineSegment, type LineSegment } from "doc-ir/internal";

/** A stroke this wide or wider paints an area. Starting value to calibrate, between two populations measured on the 193
 *  fixture PDFs (17/12/2026, axis-aligned strokes wider than 2 pt): lines drawn thick, 2.25 pt (chart legend samples, 67
 *  on 28 pages) and 4 pt (55-PA, 35); cell shading, 70.5 to 475.75 pt (47-GrandSoissons, 171 on 14 pages). */
export const MIN_AREA_STROKE_PT = 20;

/** `segment` as the edges of the area it paints when it is a stroke as wide as a cell, else as it is. */
export function strokeAreaEdges(segment: LineSegment): LineSegment[] {
  const width = segment.thickness ?? 0;
  if (width < MIN_AREA_STROKE_PT) return [segment];
  const line = classifyLineSegment(segment);
  if (line === undefined) return [segment];
  const half = width / 2;
  const box =
    line.orientation === "vertical"
      ? { xMin: line.x - half, xMax: line.x + half, yMin: line.yMin, yMax: line.yMax }
      : { xMin: line.xMin, xMax: line.xMax, yMin: line.y - half, yMax: line.y + half };
  const thickness = Math.min(box.xMax - box.xMin, box.yMax - box.yMin);
  return [
    { x1: box.xMin, y1: box.yMin, x2: box.xMin, y2: box.yMax, thickness },
    { x1: box.xMax, y1: box.yMin, x2: box.xMax, y2: box.yMax, thickness },
    { x1: box.xMin, y1: box.yMin, x2: box.xMax, y2: box.yMin, thickness },
    { x1: box.xMin, y1: box.yMax, x2: box.xMax, y2: box.yMax, thickness },
  ];
}
