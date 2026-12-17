/** A stroke as wide as a cell paints an area: it reaches the grid as the edges of that area, like a fill (17/12/2026,
 *  `47-GrandSoissons` pp. 29-40: the shading of the header and Total cells is painted as vertical strokes 70 to 212 pt
 *  wide, whose centre lines became column boundaries in the middle of the cells). */
import { describe, expect, it } from "vitest";

import { strokeAreaEdges } from "./stroke-areas";

describe("strokeAreaEdges", () => {
  it("a rule, and a line drawn thick, keep their centre line", () => {
    const rule = { x1: 57, y1: 333.6, x2: 57, y2: 405.4, thickness: 0.2 };
    expect(strokeAreaEdges(rule)).toEqual([rule]);
    // A chart's legend sample, 2.25 pt wide (06-sshrcs p49): read as a box, it took a picture's column away.
    const legend = { x1: 148.74, y1: 516.05, x2: 167.94, y2: 516.05, thickness: 2.25 };
    expect(strokeAreaEdges(legend)).toEqual([legend]);
  });

  it("a standing stroke 70.5 pt wide becomes the four edges of the cell it shades (47 p32, « N° d'échéance »)", () => {
    // FAILS WITH (17/12/2026): Cannot find module './stroke-areas' (the stroke's centre line, x = 92.18, cut the
    // header cell « N° d'échéance » in two once the Total row voted for it).
    const edges = strokeAreaEdges({ x1: 92.18, y1: 367.7, x2: 92.18, y2: 405.4, thickness: 70.48 });
    const rounded = edges.map(({ x1, y1, x2, y2, thickness }) =>
      [x1, y1, x2, y2, thickness].map((value) => Math.round((value ?? 0) * 100) / 100),
    );
    expect(rounded).toEqual([
      [56.94, 367.7, 56.94, 405.4, 37.7],
      [127.42, 367.7, 127.42, 405.4, 37.7],
      [56.94, 367.7, 127.42, 367.7, 37.7],
      [56.94, 405.4, 127.42, 405.4, 37.7],
    ]);
  });

  it("a lying thick stroke becomes its area's edges too", () => {
    const edges = strokeAreaEdges({ x1: 10, y1: 100, x2: 110, y2: 100, thickness: 30 });
    expect(edges.map((edge) => [edge.x1, edge.y1, edge.x2, edge.y2, edge.thickness])).toEqual([
      [10, 85, 10, 115, 30],
      [110, 85, 110, 115, 30],
      [10, 85, 110, 85, 30],
      [10, 115, 110, 115, 30],
    ]);
  });

  it("a slanted thick stroke and a stroke of no length stay as they are", () => {
    const slanted = { x1: 0, y1: 0, x2: 50, y2: 50, thickness: 80 };
    const dot = { x1: 5, y1: 5, x2: 5, y2: 5, thickness: 80 };
    expect(strokeAreaEdges(slanted)).toEqual([slanted]);
    expect(strokeAreaEdges(dot)).toEqual([dot]);
  });
});
