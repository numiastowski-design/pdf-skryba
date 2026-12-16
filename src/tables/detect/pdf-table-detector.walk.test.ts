/**
 * `walkPage` on hand-written operators (lot 10B characterisation): what a painted path gives (segments with their
 * thickness, the fill itself), how the graphics state, forms and marked content move the matrix, and what the walk counts
 * to decide an OCR layer. The hardening and detector tests cover the stacks and the real documents.
 */
import { isOcrLayerPage } from "../../images";
import { PAGE_SIGNAL_RULES } from "../../extractor/pdf-open";
import { describe, expect, it } from "vitest";

import { walkPage } from "./page-walk";

type Op = { operator: string; operands: unknown };
const path = (paint: string | undefined, subpaths: { x: number; y: number }[][]): Op => ({
  operator: "constructPath",
  operands: { paintOperator: 0, paint, subpaths },
});
const box = (x: number, y: number, w: number, h: number) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const matrix = (a: number, b: number, c: number, d: number, e: number, f: number): Op => ({
  operator: "transform",
  operands: { a, b, c, d, e, f },
});
const walk = (ops: Op[], isLayerVisible?: (g: unknown) => boolean) =>
  walkPage(PAGE_SIGNAL_RULES, ops, 600, 800, isLayerVisible);
const thicknesses = (ops: Op[]): number[] => [
  ...new Set(walk(ops).segments.map((s) => Math.round((s.thickness ?? 0) * 1000) / 1000)),
];
const shown = (mode?: number): Op[] => [
  ...(mode === undefined ? [] : [{ operator: "setTextRenderingMode", operands: [mode] }]),
  { operator: "showText", operands: [[]] },
];
const fullPageImage: Op = { operator: "paintImageXObject", operands: ["scan"] };

describe("walkPage: the paths", () => {
  it("a stroked path gives its edges at the line width, scaled by the matrix; a filled one at its thinnest side", () => {
    expect(thicknesses([path("stroke", [box(10, 10, 100, 50)])])).toEqual([1]);
    expect(
      thicknesses([
        { operator: "setLineWidth", operands: [2] },
        matrix(3, 0, 0, 3, 0, 0),
        path("stroke", [box(10, 10, 100, 50)]),
      ]),
    ).toEqual([6]);
    expect(thicknesses([path("fill", [box(10, 10, 100, 4)])])).toEqual([4]);
    expect(thicknesses([path("eoFill", [box(10, 10, 6, 50)])])).toEqual([6]);
  });

  it("every paint that strokes uses the line width, every one that only fills the thinnest side", () => {
    for (const paint of [
      "stroke",
      "closeStroke",
      "fillStroke",
      "eoFillStroke",
      "closeFillStroke",
      "closeEOFillStroke",
    ]) {
      expect(
        thicknesses([{ operator: "setLineWidth", operands: [2] }, path(paint, [box(10, 10, 100, 50)])]),
        paint,
      ).toEqual([2]);
    }
    for (const paint of ["fill", "eoFill"]) {
      expect(
        thicknesses([{ operator: "setLineWidth", operands: [2] }, path(paint, [box(10, 10, 100, 50)])]),
        paint,
      ).toEqual([50]);
    }
  });

  it("a path with no known paint (a clip) gives nothing; a painted path with no point gives no segment and no fill", () => {
    expect(walk([path(undefined, [box(10, 10, 100, 50)])])).toMatchObject({ segments: [], filled: [] });
    expect(walk([path("clip", [box(10, 10, 100, 50)])])).toMatchObject({ segments: [], filled: [] });
    expect(walk([path("fill", [])])).toMatchObject({ segments: [], filled: [] });
  });

  it("the fill is kept with its colour and its box in page space; a stroke alone keeps no fill", () => {
    const { filled } = walk([
      { operator: "setFillRGBColor", operands: ["#00ff00"] },
      matrix(2, 0, 0, 2, 5, 7),
      path("fill", [box(10, 10, 100, 50)]),
    ]);
    expect(filled).toEqual([{ color: "#00ff00", xMin: 25, xMax: 225, yMin: 27, yMax: 127 }]);
    expect(walk([path("stroke", [box(10, 10, 100, 50)])]).filled).toEqual([]);
    expect(walk([path("fillStroke", [box(10, 10, 100, 50)])]).filled).toHaveLength(1);
  });

  it("a fill with no area carries no ink: its edges stay, the fill does not", () => {
    for (const flat of [box(10, 10, 0, 50), box(10, 10, 50, 0)]) {
      const w = walk([path("fill", [flat])]);
      expect(w.filled).toEqual([]);
      expect(w.segments.length).toBeGreaterThan(0);
    }
  });

  it("an operator without its operand leaves the state as it was: line width, fill colour and rendering mode", () => {
    const stroked = thicknesses([
      { operator: "setLineWidth", operands: [3] },
      { operator: "setLineWidth", operands: [] },
      path("stroke", [box(0, 0, 10, 10)]),
    ]);
    expect(stroked).toEqual([3]);
    const { filled } = walk([
      { operator: "setFillRGBColor", operands: ["#123456"] },
      { operator: "setFillRGBColor", operands: [] },
      path("fill", [box(0, 0, 10, 10)]),
    ]);
    expect(filled[0]!.color).toBe("#123456");
  });

  it("q/Q restores the line width and the matrix; a form has its own matrix and gives it back at its end", () => {
    const at = (ops: Op[]) => walk([...ops, path("fill", [box(0, 0, 10, 10)])]).filled[0]!.xMin;
    expect(
      at([{ operator: "save", operands: null }, matrix(1, 0, 0, 1, 40, 0), { operator: "restore", operands: null }]),
    ).toBe(0);
    expect(
      at([
        { operator: "paintFormXObjectBegin", operands: [[1, 0, 0, 1, 30, 0]] },
        { operator: "paintFormXObjectEnd", operands: null },
      ]),
    ).toBe(0);
    const inForm = walk([
      { operator: "paintFormXObjectBegin", operands: [[1, 0, 0, 1, 30, 0]] },
      matrix(1, 0, 0, 1, 5, 0),
      path("fill", [box(0, 0, 10, 10)]),
    ]);
    expect(inForm.filled[0]!.xMin).toBe(35);
    expect(at([{ operator: "paintFormXObjectBegin", operands: [null] }])).toBe(0);
  });

  const rule = (x1: number, y1: number, x2: number, y2: number): Op =>
    path("stroke", [
      [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ],
    ]);
  const ends = (ops: Op[]) => walk(ops).segments.map((s) => [s.x1, s.y1, s.x2, s.y2].map((v) => Math.round(v)));
  const form = (bbox: unknown, ...paths: Op[]): Op[] => [
    { operator: "paintFormXObjectBegin", operands: [[1, 0, 0, 1, 100, 100], bbox] },
    ...paths,
  ];
  const clipTo = (x: number, y: number, w: number, h: number): Op => ({
    operator: "constructPath",
    operands: { paintOperator: 0, paint: "endPath", clip: true, subpaths: [box(x, y, w, h)] },
  });

  it("a form's /BBox clips its strokes and fills: outside it nothing reaches the grid, across it only the inside part does", () => {
    // A form moved to (100, 100) whose box is 50 × 50 of its own space: the page sees 100..150 on both axes. Real case: a
    // datasheet places a whole CAD sheet and shows one window of it (sd-4979761 p5). Decided 05/12/2026: everything the
    // reader does not see is cleaned first (colour on colour aside).
    expect(ends(form([0, 0, 50, 50], rule(-400, 20, -300, 20)))).toEqual([]);
    expect(ends(form([0, 0, 50, 50], rule(-400, 20, 30, 20)))).toEqual([[100, 120, 130, 120]]);
    expect(ends(form([0, 0, 50, 50], rule(10, 20, 30, 20)))).toEqual([[110, 120, 130, 120]]);
    // Nested forms: the inner box is cut by the outer one. No usable box: nothing is clipped.
    expect(
      ends([
        ...form([0, 0, 50, 50]),
        {
          operator: "paintFormXObjectBegin",
          operands: [
            [1, 0, 0, 1, 0, 0],
            [0, 0, 500, 500],
          ],
        },
        rule(10, 80, 40, 80),
      ]),
    ).toEqual([]);
    expect(ends(form([0, 0, 50], rule(-400, 20, -300, 20)))).toEqual([[-300, 120, -200, 120]]);
    expect(ends(form(null, rule(-400, 20, -300, 20)))).toEqual([[-300, 120, -200, 120]]);
    // After the form's end, its window is gone.
    expect(
      ends([...form([0, 0, 50, 50]), { operator: "paintFormXObjectEnd", operands: null }, rule(0, 5, 20, 5)]),
    ).toEqual([[0, 5, 20, 5]]);
    // A flat fill wholly outside the window is no fill; one across it is cut to it.
    const fills = (x: number) =>
      walk(form([0, 0, 50, 50], path("fill", [box(x, 10, 20, 20)]))).filled.map((f) => [f.xMin, f.xMax]);
    expect(fills(-400)).toEqual([]);
    expect(fills(40)).toEqual([[140, 150]]);
  });

  it("a clipping path (`W n`) clips the strokes and fills painted after it, until the `Q` that restores the state", () => {
    expect(ends([clipTo(0, 0, 100, 100), rule(200, 50, 300, 50)])).toEqual([]);
    expect(ends([clipTo(0, 0, 100, 100), rule(50, 50, 300, 50)])).toEqual([[50, 50, 100, 50]]);
    expect(
      ends([
        { operator: "save", operands: null },
        clipTo(0, 0, 100, 100),
        { operator: "restore", operands: null },
        rule(200, 50, 300, 50),
      ]),
    ).toEqual([[200, 50, 300, 50]]);
    // Two clips intersect.
    expect(ends([clipTo(0, 0, 100, 100), clipTo(60, 0, 100, 100), rule(0, 50, 300, 50)])).toEqual([[60, 50, 100, 50]]);
    expect(walk([clipTo(0, 0, 100, 100), path("fill", [box(200, 0, 10, 10)])]).filled).toEqual([]);
  });

  it("a stroke at stroke opacity 0 and a pure fill at fill opacity 0 give no segment; a fill-and-stroke keeps its visible part", () => {
    const gs = (key: "ca" | "CA"): Op => ({ operator: "setGState", operands: [[[key, 0]]] });
    expect(ends([gs("CA"), rule(0, 5, 20, 5)])).toEqual([]);
    expect(ends([gs("ca"), rule(0, 5, 20, 5)])).toEqual([[0, 5, 20, 5]]);
    const square = (paint: string) => path(paint, [box(0, 0, 10, 10)]);
    const plain = (paint: string) => walk([square(paint)]).segments.length;
    expect(plain("fill")).toBeGreaterThan(0);
    expect(walk([gs("ca"), square("fill")]).segments).toEqual([]);
    expect(walk([gs("CA"), square("fill")]).segments).toHaveLength(plain("fill"));
    expect(walk([gs("ca"), square("fillStroke")]).segments).toHaveLength(plain("fillStroke"));
    expect(walk([gs("CA"), square("fillStroke")]).segments).toHaveLength(plain("fillStroke"));
    // The visible fill of a fill-and-stroke whose stroke is invisible draws at its thinnest side, not the line width.
    expect(
      thicknesses([{ operator: "setLineWidth", operands: [2] }, gs("CA"), path("fillStroke", [box(0, 0, 100, 4)])]),
    ).toEqual([4]);
    expect(walk([gs("CA"), gs("ca"), path("fillStroke", [box(0, 0, 10, 10)])]).segments).toEqual([]);
  });

  it("a fill over the whole sheet, edge to edge, is the page's background: its sides are no table lines", () => {
    // Real case: a Canva booklet (fixture 26) paints a white rectangle the size of each page; its four sides made one
    // table of the whole page, which swallowed the titles and the column beside a picture (decided 06/12/2026: a frame
    // nobody sees must not exist, and the page reads in layouts). The page is 600 x 800 here.
    expect(walk([path("fill", [box(0, 0, 600, 800)])]).segments).toEqual([]);
    expect(walk([path("fill", [box(-1, 9, 601, 801)])]).segments).toEqual([]);
    // A large panel with a margin is not the background; nor is a stroked page border (a drawn, visible frame).
    expect(walk([path("fill", [box(20, 20, 560, 760)])]).segments.length).toBeGreaterThan(0);
    expect(walk([path("stroke", [box(0, 0, 600, 800)])]).segments.length).toBeGreaterThan(0);
  });
});

describe("walkPage: the ExtGState and zero values", () => {
  const filledAfter = (gs: unknown): number =>
    walk([{ operator: "setGState", operands: gs }, path("fill", [box(0, 0, 10, 10)])]).filled.length;

  it("only `ca` set to exactly 0 removes the fill; any other value, key, shape or order does not", () => {
    expect(filledAfter([[["ca", 0]]])).toBe(0);
    expect(filledAfter([[["ca", 0.5]]])).toBe(1);
    expect(filledAfter([[["CA", 0]]])).toBe(1);
    expect(filledAfter([[["ca", "0"]]])).toBe(1);
    expect(filledAfter([[["ca"]]])).toBe(1);
    expect(filledAfter([["ca", 0]])).toBe(1);
    expect(filledAfter([null])).toBe(1);
    expect(filledAfter(null)).toBe(1);
    expect(
      filledAfter([
        [
          ["LW", 3],
          ["ca", 0],
        ],
      ]),
    ).toBe(0);
    // The last `ca` of the dictionary wins.
    expect(
      filledAfter([
        [
          ["ca", 0],
          ["ca", 1],
        ],
      ]),
    ).toBe(1);
    expect(
      filledAfter([
        [
          ["ca", 1],
          ["ca", 0],
        ],
      ]),
    ).toBe(0);
  });

  it("a line width of 0 is a width (hairline), not an absent operand; an empty colour is a colour", () => {
    expect(
      thicknesses([
        { operator: "setLineWidth", operands: [2] },
        { operator: "setLineWidth", operands: [0] },
        path("stroke", [box(0, 0, 10, 10)]),
      ]),
    ).toEqual([0]);
    expect(
      walk([{ operator: "setFillRGBColor", operands: [""] }, path("fill", [box(0, 0, 10, 10)])]).filled[0]!.color,
    ).toBe("");
  });
});

describe("walkPage: the images", () => {
  it("an image box is the unit square through the matrix, with its name and its drawn width; a rotated one draws its own edge", () => {
    expect(
      walk([matrix(100, 0, 0, 40, 20, 30), { operator: "paintImageXObject", operands: ["a"] }]).imageBoxes,
    ).toEqual([{ name: "a", xMin: 20, xMax: 120, yMin: 30, yMax: 70, drawnWidth: 100, isArtifact: false }]);
    const [rotated] = walk([
      matrix(0, 40, -100, 0, 150, 30),
      { operator: "paintImageXObject", operands: ["r"] },
    ]).imageBoxes;
    expect([rotated!.xMin, rotated!.xMax, rotated!.yMin, rotated!.yMax, rotated!.drawnWidth]).toEqual([
      50,
      150,
      30,
      30 + 40,
      40,
    ]);
  });

  it("a picture whose pixels' axes are not the page's, row 0 at the top, is marked turned (16/12/2026)", () => {
    // The plain bands of a cover (`images/cover-crop.ts`) are read in the pixels' rows and columns: they map to the
    // page's edges only for an upright picture. Failure value: no mark, so a flipped picture's band would be cut on the
    // wrong side.
    // FAILS WITH (16/12/2026): expected [ undefined, undefined, undefined ] to deeply equal [ undefined, true, true ]
    const turnedOf = (a: number, b: number, c: number, d: number): boolean | undefined =>
      walk([matrix(a, b, c, d, 20, 30), { operator: "paintImageXObject", operands: ["a"] }]).imageBoxes[0]!.turned;
    expect([turnedOf(100, 0, 0, 40), turnedOf(0, 40, -100, 0), turnedOf(100, 0, 0, -40)]).toEqual([
      undefined,
      true,
      true,
    ]);
  });

  it("an image whose first operand is not a name has no box (inline images are counted for the scan verdict only)", () => {
    expect(
      walk([
        matrix(100, 0, 0, 40, 0, 0),
        { operator: "paintInlineImageXObject", operands: [{ width: 1 }] },
        { operator: "paintImageXObject", operands: [7] },
      ]).imageBoxes,
    ).toEqual([]);
  });

  it("an image painted in a form uses the form's matrix", () => {
    const [b] = walk([
      { operator: "paintFormXObjectBegin", operands: [[2, 0, 0, 2, 10, 10]] },
      matrix(5, 0, 0, 5, 0, 0),
      { operator: "paintImageXObject", operands: ["f"] },
    ]).imageBoxes;
    expect([b!.xMin, b!.xMax, b!.yMin, b!.yMax]).toEqual([10, 20, 10, 20]);
  });
});

describe("walkPage: the OCR layer verdict", () => {
  const cover = (fraction: number): Op =>
    matrix(Math.sqrt(fraction * 600 * 800), 0, 0, Math.sqrt(fraction * 600 * 800), 0, 0);
  const verdict = (text: Op[], fraction: number, isLayerVisible?: (g: unknown) => boolean): boolean =>
    isOcrLayerPage(
      walk([cover(fraction), fullPageImage, { operator: "restore", operands: null }, ...text], isLayerVisible).scan,
    );

  it("invisible text, no visible text and an image over 80 % of the page: an OCR layer", () => {
    expect(verdict(shown(3), 0.9)).toBe(true);
    expect(verdict(shown(7), 0.9)).toBe(true);
  });

  it("each of the three conditions is needed", () => {
    expect(verdict(shown(3), 0.5)).toBe(false);
    expect(verdict([], 0.9)).toBe(false);
    expect(verdict([...shown(3), ...shown(0)], 0.9)).toBe(false);
    expect(verdict(shown(0), 0.9)).toBe(false);
    expect(verdict(shown(1), 0.9)).toBe(false);
  });

  it("80 % is enough, and the largest image counts, not the sum", () => {
    expect(verdict(shown(3), 0.8)).toBe(true);
    expect(verdict(shown(3), 0.79)).toBe(false);
    const halves = walk([
      matrix(Math.sqrt(0.5 * 480000), 0, 0, Math.sqrt(0.5 * 480000), 0, 0),
      fullPageImage,
      fullPageImage,
      ...shown(3),
    ]);
    expect(isOcrLayerPage(halves.scan)).toBe(false);
  });

  it("a rendering mode set without its operand reads as 0 (visible)", () => {
    expect(
      isOcrLayerPage(
        walk([
          cover(0.9),
          fullPageImage,
          { operator: "setTextRenderingMode", operands: [3] },
          { operator: "setTextRenderingMode", operands: [] },
          { operator: "showText", operands: [[]] },
        ]).scan,
      ),
    ).toBe(false);
  });

  it("the mode is part of the graphics state: set inside q, it is gone after Q", () => {
    const ops: Op[] = [
      cover(0.9),
      fullPageImage,
      { operator: "save", operands: null },
      { operator: "setTextRenderingMode", operands: [3] },
      { operator: "restore", operands: null },
      { operator: "showText", operands: [[]] },
    ];
    expect(isOcrLayerPage(walk(ops).scan)).toBe(false);
  });

  it("a page with no area never reads an image as covering it", () => {
    expect(
      isOcrLayerPage(
        walkPage(PAGE_SIGNAL_RULES, [matrix(100, 0, 0, 100, 0, 0), fullPageImage, ...shown(3)], 0, 800).scan,
      ),
    ).toBe(false);
  });

  it("text in a switched-off layer counts for neither side; a layer that is on counts", () => {
    const layer = (group: string): Op[] => [
      { operator: "beginMarkedContentProps", operands: ["OC", group] },
      ...shown(0),
      { operator: "endMarkedContent", operands: null },
    ];
    const off = (g: unknown) => g !== "off";
    expect(verdict([...shown(3), ...layer("off")], 0.9, off)).toBe(true);
    expect(verdict([...shown(3), ...layer("on")], 0.9, off)).toBe(false);
  });

  it("an image inside an artifact section is flagged, one after its end is not", () => {
    const ops: Op[] = [
      { operator: "beginMarkedContent", operands: ["Artifact"] },
      { operator: "paintImageXObject", operands: ["in"] },
      { operator: "endMarkedContent", operands: null },
      { operator: "beginMarkedContentProps", operands: ["Span", {}] },
      { operator: "paintImageXObject", operands: ["span"] },
      { operator: "endMarkedContent", operands: null },
      { operator: "paintImageXObject", operands: ["out"] },
    ];
    expect(walk(ops).imageBoxes.map((b) => [b.name, b.isArtifact])).toEqual([
      ["in", true],
      ["span", false],
      ["out", false],
    ]);
  });
});
