/**
 * THE GRIDS INSIDE A FRAME (17/12/2026; sample_2653, sample_2666, sample_5233 p1). A form drawn in a frame: a box of
 * labels, a bordered checklist, a box for notes, each set inside the frame's borders, the frame cut by its own rules
 * across it. The vote (`./vector-grid.ts`) elects the frame, ONE column, and drops what it holds as nested: the frame
 * was published flat (the one-column rule), the checklist « Task | Status » as « Task Status ». Worse, the frame's rules
 * crossing the gap between two boxes chain their sides into one (`./vector-grid.ts#mergeCollinear`, its written limit
 * « beside a page frame the union stays »).
 *
 * The rule, two readings that must agree:
 * - THE INK: the grid is one column, and the thin rules lying wholly inside its borders (`SAME_POSITION_PT` clear of
 *   them: a rule touching the frame is the frame's own) build grids of their own (the same vote, on them alone; the
 *   frame's rules left out, the boxes' sides no longer chain);
 * - THE TEXT: no word stands beside one of these grids, in its height but outside its width. A cell drawn inside a
 *   table's row is no frame's content (18 p16: a box round the middle cell of « Nombre de pages traitées | … |
 *   Nombre de demandes », its neighbours' words beside it).
 * Then the grids inside take the frame's place: its text around them is read as the page's prose, as the frame's
 * one column was. Fills are not read (thicker than `MAX_SEPARATOR_THICKNESS`): the bars of a chart in a frame make no
 * table (55 p14). Anything else abstains: the frame stays. No new threshold.
 * Not here: the vote (`./vector-grid.ts`); what a grid publishes (`../render/pdf-table-render.ts`).
 * Pure. Called by: the detector (`./pdf-table-detector.ts`), on the vote's grids.
 */
import type { ClassifiedLine, Fragment, TableGrid } from "doc-ir/internal";
import { SAME_POSITION_PT } from "../rules";
import { buildGridsFromVectorLines, MAX_SEPARATOR_THICKNESS } from "./vector-grid";

/** Is a word beside the grid: its centre in the grid's height, its box wholly left or right of the grid's width? */
const hasWordBeside = (grid: TableGrid, fragments: readonly Fragment[]): boolean => {
  const left = grid.colBoundaries[0]!;
  const right = grid.colBoundaries[grid.colBoundaries.length - 1]!;
  const top = grid.rowBoundaries[0]!;
  const bottom = grid.rowBoundaries[grid.rowBoundaries.length - 1]!;
  return fragments.some((fragment) => {
    const centre = fragment.y + fragment.height / 2;
    return (
      fragment.text.trim().length > 0 &&
      centre < top &&
      centre > bottom &&
      (fragment.x + fragment.width <= left || fragment.x >= right)
    );
  });
};

/** The grids of the page, each one-column frame that holds grids of its own replaced by them, when ink and text agree. */
export function withFrameContents(
  grids: readonly TableGrid[],
  lines: readonly ClassifiedLine[],
  fragments: readonly Fragment[],
): TableGrid[] {
  return grids.flatMap((grid) => {
    if (grid.colBoundaries.length !== 2) return [grid];
    const [left, right] = grid.colBoundaries as [number, number];
    const top = grid.rowBoundaries[0]!;
    const bottom = grid.rowBoundaries[grid.rowBoundaries.length - 1]!;
    const isInX = (x: number): boolean => x > left + SAME_POSITION_PT && x < right - SAME_POSITION_PT;
    const isInY = (y: number): boolean => y > bottom + SAME_POSITION_PT && y < top - SAME_POSITION_PT;
    const inside = lines.filter(
      (line) =>
        (line.thickness ?? 0) <= MAX_SEPARATOR_THICKNESS &&
        (line.orientation === "vertical"
          ? isInX(line.x) && isInY(line.yMin) && isInY(line.yMax)
          : isInY(line.y) && isInX(line.xMin) && isInX(line.xMax)),
    );
    const nested = buildGridsFromVectorLines(inside);
    return nested.length > 0 && !nested.some((inner) => hasWordBeside(inner, fragments)) ? nested : [grid];
  });
}
