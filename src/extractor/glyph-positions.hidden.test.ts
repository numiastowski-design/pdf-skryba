/**
 * `readGlyphs` with a layer verdict (lot 10B characterisation): which glyph a viewer does not show carries `hiddenReason`
 * (`"layer"` inside a switched-off optional-content section, `"mode"` in text rendering mode 3) or `isUnpainted` (mode 7),
 * how those sections nest against `q`/`Q`, how form XObjects move the glyphs, and which operators the walk refuses or
 * ignores. Operator lists are written by hand, one glyph per `Tj`, at the origin of its line so a position names the glyph.
 */
import { describe, expect, it } from "vitest";

import { ReaderError } from "doc-ir";
import { readGlyphs, type NamedOperator } from "./glyph-positions";
import { MAX_SHELTER_BOXES_PER_PAGE, MAX_SHELTER_TESTS_PER_PAGE } from "./glyph-shelters";

const glyph = (unicode: string, width = 500): Record<string, unknown> => ({ unicode, width, isSpace: false });
const matrix = (e: number, f: number) => ({ a: 1, b: 0, c: 0, d: 1, e, f });

/** `BT /F 10 Tf <ops> ET`, one glyph "x" shown at x = 100 after the given operators. */
const show = (text: string, at = 0): NamedOperator[] => [
  { operator: "setTextMatrix", operands: matrix(100 + at, 700) },
  { operator: "showText", operands: [[glyph(text)]] },
];
const header: NamedOperator[] = [
  { operator: "beginText", operands: null },
  { operator: "setFont", operands: ["f1", 10] },
];
const visible = (group: unknown): boolean => group !== "off";
const OC_OFF: NamedOperator = { operator: "beginMarkedContentProps", operands: ["OC", "off"] };
const OC_ON: NamedOperator = { operator: "beginMarkedContentProps", operands: ["OC", "on"] };
const EMC: NamedOperator = { operator: "endMarkedContent", operands: null };
const marks = (ops: NamedOperator[], layer: ((g: unknown) => boolean) | undefined = visible) =>
  readGlyphs([...header, ...ops], layer).map(
    (g) => `${g.text}:${g.hiddenReason ?? (g.isUnpainted === true ? "unpainted" : "-")}`,
  );

describe("readGlyphs - what a viewer does not show", () => {
  it("without a verdict nothing is flagged, whatever the document says", () => {
    const ops: NamedOperator[] = [OC_OFF, { operator: "setTextRenderingMode", operands: [3] }, ...show("a"), EMC];
    const [g] = readGlyphs([...header, ...ops]);
    expect(g!.text).toBe("a");
    expect("hiddenReason" in g!).toBe(false);
    expect("isUnpainted" in g!).toBe(false);
  });

  // Mode 7 is judged on what is painted through it (arXiv:2606.15020): a clip nothing is painted through hides its text.
  it("mode 3 is hidden by mode, mode 7 with nothing painted through is hidden by clip, the other modes carry no mark", () => {
    const at = (mode: number) => marks([{ operator: "setTextRenderingMode", operands: [mode] }, ...show("a")]);
    expect(at(3)).toEqual(["a:mode"]);
    expect(at(7)).toEqual(["a:clip"]);
    for (const mode of [0, 1, 2, 4, 5, 6]) expect(at(mode)).toEqual(["a:-"]);
  });

  it("mode 7 WITH a fill painted through it keeps its letters: a gradient title is never lost", () => {
    const painted = [
      { operator: "setTextRenderingMode", operands: [7] },
      ...show("a"),
      { operator: "constructPath", operands: { paint: "fill", minMax: [0, 0, 100, 100] } },
    ];
    // Failure value: « a:clip », a title clipped then painted, lost.
    expect(marks(painted)).toEqual(["a:unpainted"]);
  });

  it("the marks are separate keys: a mode 7 glyph carries BOTH its mark and its verdict, a plain one neither", () => {
    const [stencil, plain] = readGlyphs(
      [
        ...header,
        { operator: "setTextRenderingMode", operands: [7] },
        ...show("a"),
        { operator: "setTextRenderingMode", operands: [0] },
        ...show("b", 50),
      ],
      visible,
    );
    // `isUnpainted` says what the operator painted, `hiddenReason: "clip"` what the page showed: the second decides, the first
    // still feeds the scanned-page verdict.
    expect(Object.keys(stencil!)).toContain("isUnpainted");
    expect(stencil!.hiddenReason).toBe("clip");
    expect("hiddenReason" in plain!).toBe(false);
    expect("isUnpainted" in plain!).toBe(false);
  });

  it("the mode may arrive as a bare number or as an argument list; a missing argument means 0", () => {
    expect(marks([{ operator: "setTextRenderingMode", operands: 3 }, ...show("a")])).toEqual(["a:mode"]);
    expect(marks([{ operator: "setTextRenderingMode", operands: [3] }, ...show("a")])).toEqual(["a:mode"]);
    expect(
      marks([
        { operator: "setTextRenderingMode", operands: [3] },
        { operator: "setTextRenderingMode", operands: [] },
        ...show("a"),
      ]),
    ).toEqual(["a:-"]);
    expect(
      marks([
        { operator: "setTextRenderingMode", operands: [3] },
        { operator: "setTextRenderingMode", operands: null },
        ...show("a"),
      ]),
    ).toEqual(["a:-"]);
  });

  it("a glyph inside a switched-off layer is hidden by layer, even in mode 3; a layer that is on hides nothing", () => {
    expect(marks([OC_OFF, ...show("a"), EMC, ...show("b", 50)])).toEqual(["a:layer", "b:-"]);
    expect(marks([OC_OFF, { operator: "setTextRenderingMode", operands: [3] }, ...show("a"), EMC])).toEqual([
      "a:layer",
    ]);
    expect(marks([OC_ON, ...show("a"), EMC])).toEqual(["a:-"]);
  });

  it("the layer stack is independent of q/Q: a Q inside the section does not show the layer again", () => {
    const ops: NamedOperator[] = [
      { operator: "save", operands: null },
      OC_OFF,
      { operator: "restore", operands: null },
      ...show("a"),
      EMC,
      ...show("b", 50),
    ];
    expect(marks(ops)).toEqual(["a:layer", "b:-"]);
    const nested: NamedOperator[] = [OC_OFF, OC_ON, ...show("a"), EMC, ...show("b", 50), EMC, ...show("c", 100)];
    expect(marks(nested)).toEqual(["a:layer", "b:layer", "c:-"]);
  });

  it("only an `OC` section with a group can hide: a plain section, another tag, a null group and a surplus EMC do not", () => {
    expect(marks([{ operator: "beginMarkedContent", operands: ["Span"] }, ...show("a"), EMC])).toEqual(["a:-"]);
    expect(marks([{ operator: "beginMarkedContentProps", operands: ["Span", "off"] }, ...show("a"), EMC])).toEqual([
      "a:-",
    ]);
    expect(marks([{ operator: "beginMarkedContentProps", operands: ["OC", null] }, ...show("a"), EMC])).toEqual([
      "a:-",
    ]);
    expect(marks([{ operator: "beginMarkedContentProps", operands: null }, ...show("a"), EMC])).toEqual(["a:-"]);
    expect(marks([EMC, ...show("a")])).toEqual(["a:-"]);
  });
});

describe("readGlyphs - form XObjects and the other operators", () => {
  it("a form's /Matrix moves its glyphs and is given back at its end; a form without a usable matrix does not move them", () => {
    const withForm = (formArgs: unknown): number[] =>
      readGlyphs([
        ...header,
        { operator: "paintFormXObjectBegin", operands: formArgs },
        ...show("a"),
        { operator: "paintFormXObjectEnd", operands: null },
        ...show("b"),
      ]).map((g) => g.x);
    expect(withForm([[1, 0, 0, 1, 20, 0]])).toEqual([120, 100]);
    expect(withForm([null])).toEqual([100, 100]);
    expect(withForm(null)).toEqual([100, 100]);
  });

  it("a form's /BBox clips its glyphs: one wholly outside is hidden (`clip`), even without a layer verdict; one partly inside is shown", () => {
    // The glyph "a" sits at x 100..105, y 700..710 (font 10, width 500). Real case: the title block of a CAD sheet
    // placed whole on a datasheet page, outside the window its form shows (sd-4979761 p5: DRAWN, CHECKED, TITLE).
    const inForm = (bbox: unknown, layer?: (g: unknown) => boolean) =>
      marks(
        [
          { operator: "paintFormXObjectBegin", operands: [[1, 0, 0, 1, 0, 0], bbox] },
          ...show("a"),
          { operator: "paintFormXObjectEnd", operands: null },
          ...show("b"),
        ],
        layer,
      );
    expect(inForm([0, 0, 50, 50])).toEqual(["a:clip", "b:-"]);
    expect(inForm([0, 0, 50, 50], undefined)).toEqual(["a:clip", "b:-"]);
    expect(inForm([0, 0, 102, 800])).toEqual(["a:-", "b:-"]);
    expect(inForm([90, 690, 200, 800])).toEqual(["a:-", "b:-"]);
    expect(inForm(null)).toEqual(["a:-", "b:-"]);
  });

  it("a clipping path (`W n`) hides the glyphs wholly outside it until the `Q` that restores the state; one partly inside is shown", () => {
    // The glyph "a" sits at x 100..105, y 700..710. Decided 05/12/2026: everything the reader does not see is cleaned.
    const clipTo = (x0: number, y0: number, x1: number, y1: number): NamedOperator => ({
      operator: "constructPath",
      operands: {
        paint: "endPath",
        clip: true,
        subpaths: [
          [
            { x: x0, y: y0 },
            { x: x1, y: y0 },
            { x: x1, y: y1 },
            { x: x0, y: y1 },
          ],
        ],
      },
    });
    const clipped = (clip: NamedOperator, layer?: (g: unknown) => boolean) =>
      marks(
        [
          { operator: "save", operands: null },
          clip,
          ...show("a"),
          { operator: "restore", operands: null },
          ...show("b"),
        ],
        layer,
      );
    expect(clipped(clipTo(0, 0, 50, 50))).toEqual(["a:clip", "b:-"]);
    expect(clipped(clipTo(0, 0, 50, 50), undefined)).toEqual(["a:clip", "b:-"]);
    expect(clipped(clipTo(0, 0, 102, 800))).toEqual(["a:-", "b:-"]);
    expect(clipped(clipTo(0, 0, 600, 800))).toEqual(["a:-", "b:-"]);
    // A path that is painted without `W` clips nothing.
    expect(
      clipped({ ...clipTo(0, 0, 50, 50), operands: { ...(clipTo(0, 0, 50, 50).operands as object), clip: false } }),
    ).toEqual(["a:-", "b:-"]);
  });

  it("a clipping path is left by a glyph's INK, up to the top its font declares, not by its em box", () => {
    // 05-libya p3: « Theory » set 0.6 pt under the window of its Word shape, its em box reaching into it, its ink not.
    // The glyph "a" sits at y 700..710 (10 pt); the window starts at y 708. Failure value: « a:- », the label published.
    const window: NamedOperator = {
      operator: "constructPath",
      operands: {
        paint: "endPath",
        clip: true,
        subpaths: [
          [
            { x: 0, y: 708 },
            { x: 600, y: 708 },
            { x: 600, y: 800 },
            { x: 0, y: 800 },
          ],
        ],
      },
    };
    const readWithTop = (top: number | undefined) =>
      readGlyphs([...header, window, ...show("a")], visible, undefined, undefined, () => top).map(
        (g) => `${g.text}:${g.hiddenReason ?? "-"}`,
      );
    expect(readWithTop(0.75)).toEqual(["a:clip"]);
    // A font that declares nothing keeps its em box: a glyph partly inside is shown.
    expect(readWithTop(undefined)).toEqual(["a:-"]);
    expect(readWithTop(0.85)).toEqual(["a:-"]);
  });

  it("a form is a graphics state of its own: cm, Tf and Tc inside it are gone after its end", () => {
    const ops: NamedOperator[] = [
      ...header,
      { operator: "paintFormXObjectBegin", operands: [[1, 0, 0, 1, 0, 0]] },
      { operator: "transform", operands: matrix(5, 0) },
      { operator: "setCharSpacing", operands: [3] },
      { operator: "setFont", operands: ["f2", 20] },
      ...show("a"),
      { operator: "paintFormXObjectEnd", operands: null },
      ...show("b"),
    ];
    const [a, b] = readGlyphs(ops);
    expect([a!.x, a!.width, a!.height]).toEqual([105, 13, 20]);
    expect([b!.x, b!.width, b!.height]).toEqual([100, 5, 10]);
  });

  it("cm composes with the CTM, and T*, TD, Ts and Tz read the state they set", () => {
    const ops: NamedOperator[] = [
      ...header,
      { operator: "transform", operands: { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 } },
      { operator: "setLeadingMoveText", operands: [10, -14] },
      { operator: "setTextRise", operands: [4] },
      { operator: "setHScale", operands: [50] },
      { operator: "showText", operands: [[glyph("a", 1000)]] },
      { operator: "nextLine", operands: null },
      { operator: "showText", operands: [[glyph("b", 1000)]] },
    ];
    const [a, b] = readGlyphs(ops);
    // TD 10 -14 puts the origin at (10, -14), the rise 4 lifts it, the CTM doubles: (20, 2*(-14+4)).
    expect([a!.x, a!.y]).toEqual([20, -20]);
    // 1000/1000 * 10 * 0.5 = 5 wide, doubled by the CTM; T* goes down by the leading (14) set by TD.
    expect(a!.width).toBe(10);
    expect([b!.x, b!.y]).toEqual([20, -48]);
  });

  it("a show operator whose argument is not a list shows nothing and does not fail; a non-number kerning item moves nothing", () => {
    expect(
      readGlyphs([
        ...header,
        { operator: "showText", operands: null },
        { operator: "showSpacedText", operands: ["x"] },
        { operator: "showText", operands: [null] },
      ]),
    ).toEqual([]);
  });

  it("refuses the operators it cannot place, by name, and lets the ones it does not need pass", () => {
    for (const operator of ["nextLineShowText", "nextLineSetSpacingShowText", "setCharSpacing2", "setTextFont"]) {
      const error = (() => {
        try {
          readGlyphs([{ operator, operands: null }]);
        } catch (e) {
          return e;
        }
        return undefined;
      })();
      expect(error, operator).toBeInstanceOf(ReaderError);
      expect((error as ReaderError).message).toContain(operator);
    }
    for (const operator of ["endText", "fill", "setFillRGBColor", "paintImageXObject"])
      expect(() => readGlyphs([{ operator, operands: null }]), operator).not.toThrow();
  });

  it("a matrix operator whose argument was not decoded fails, naming the operator", () => {
    for (const operator of ["transform", "setTextMatrix"]) {
      expect(() => readGlyphs([{ operator, operands: [1, 0, 0, 1, 0, 0] }]), operator).toThrow(
        new RegExp(`^${operator}:`),
      );
    }
  });

  it("the run id is the index of the showing operator", () => {
    const ids = readGlyphs([...header, ...show("a"), { operator: "fill", operands: null }, ...show("b", 50)]).map(
      (g) => g.runId,
    );
    expect(ids).toEqual([3, 6]);
  });

  it("a kerning number moves the text matrix by itself: the character spacing is not added for it", () => {
    const ops: NamedOperator[] = [
      ...header,
      { operator: "setCharSpacing", operands: [2] },
      { operator: "setTextMatrix", operands: matrix(100, 700) },
      { operator: "showText", operands: [[glyph("a", 500), -1000, glyph("b", 500)]] },
    ];
    const [a, b] = readGlyphs(ops);
    // a advances 500/1000*10 + 2 = 7; the kerning -1000 adds 10; nothing else.
    expect([a!.x, b!.x]).toEqual([100, 117]);
  });

  it("a glyph with no text is not a fragment, but it still advances the text matrix; a missing width advances by the spacing only", () => {
    const ops: NamedOperator[] = [
      ...header,
      { operator: "setTextMatrix", operands: matrix(100, 700) },
      {
        operator: "showText",
        operands: [[glyph("a", 500), { unicode: "", width: 500 }, { width: 400 }, { unicode: "c" }, glyph("b", 500)]],
      },
    ];
    const fragments = readGlyphs(ops);
    expect(fragments.map((g) => [g.text, g.x])).toEqual([
      ["a", 100],
      ["c", 114],
      ["b", 114],
    ]);
  });
});

describe("readGlyphs — a glyph painted in the colour of the page is hidden by its paint (05/11/2026)", () => {
  // Federal Register `sd-4133285`: the typesetter's line « VerDate Sep<11>2014 … » and the margin stamp « asabaliauskas on
  // DSK5VPTVN1PROD with NOTICES » are drawn after `1 g` — white on the white page, 6.5 pt: present in the text, invisible
  // on paper, and published as a false footer. White text over a dark fill painted BEFORE it is what a viewer shows.
  const fill = (hex: string): NamedOperator => ({ operator: "setFillRGBColor", operands: [hex] });
  const box = (x0: number, y0: number, x1: number, y1: number): NamedOperator => ({
    operator: "constructPath",
    operands: {
      paintOperator: 0,
      paint: "fill",
      subpaths: [
        [
          { x: x0, y: y0 },
          { x: x1, y: y0 },
          { x: x1, y: y1 },
          { x: x0, y: y1 },
        ],
      ],
    },
  });

  it("🔴 white text on the bare page is hidden by its paint", () => {
    expect(marks([fill("#ffffff"), ...show("a")])).toEqual(["a:paint"]);
  });

  it("🔴 white text over a dark box painted before it is shown", () => {
    expect(marks([fill("#003366"), box(50, 650, 400, 750), fill("#ffffff"), ...show("a")])).toEqual(["a:-"]);
  });

  it("🔴 white text whose first glyph starts ON the left edge of its dark box is shown (moj data sharing guidance p23)", () => {
    // A Word cell: dark blue fill from x 71.664, white bold « Interviews or » set from x 71.664. The glyph's origin fell
    // a rounding error left of the box, so « I » and « Q » were dropped as white on the bare page. The glyph's MIDDLE
    // decides: here 102.5, inside the box.
    expect(marks([fill("#003366"), box(100.000001, 650, 400, 750), fill("#ffffff"), ...show("a")])).toEqual(["a:-"]);
    // Its baseline on the box's bottom edge, the same.
    expect(marks([fill("#003366"), box(50, 700.000001, 400, 750), fill("#ffffff"), ...show("a")])).toEqual(["a:-"]);
  });

  it("a white glyph whose middle is off the dark box stays hidden: a box touching its right side does not shelter it", () => {
    expect(marks([fill("#003366"), box(103, 650, 400, 750), fill("#ffffff"), ...show("a")])).toEqual(["a:paint"]);
  });

  it("a white box shelters nothing, and a dark box elsewhere on the page neither", () => {
    expect(marks([fill("#ffffff"), box(50, 650, 400, 750), ...show("a")])).toEqual(["a:paint"]);
    expect(marks([fill("#003366"), box(50, 50, 400, 150), fill("#ffffff"), ...show("a")])).toEqual(["a:paint"]);
  });

  it("black text, and text whose white a `Q` restores to black, carry no mark", () => {
    expect(marks([fill("#000000"), ...show("a")])).toEqual(["a:-"]);
    expect(
      marks([
        { operator: "save", operands: null },
        fill("#ffffff"),
        { operator: "restore", operands: null },
        ...show("a"),
      ]),
    ).toEqual(["a:-"]);
  });

  it("without a verdict nothing is flagged, as for the other marks", () => {
    const [g] = readGlyphs([...header, fill("#ffffff"), ...show("a")]);
    expect("hiddenReason" in g!).toBe(false);
  });

  it("🔴 a white digit on a coloured DISC is shown: the box of a path of curves is its `minMax`, not its decoded points", () => {
    // The disc of `pdf.test.ts#makePdfWithDiscInCell`: moveTo then four curves, which the subpath decoder stops at.
    const disc: NamedOperator = {
      operator: "constructPath",
      operands: { paintOperator: 0, paint: "fill", subpaths: [[{ x: 115, y: 700 }]], minMax: [85, 685, 115, 715] },
    };
    expect(marks([fill("#008000"), disc, fill("#ffffff"), ...show("a")])).toEqual(["a:-"]);
  });

  it("🔴 a white title over a painted IMAGE is shown (safedocs 0000669, a cover on a full-page photo)", () => {
    // The image is drawn in the unit square under the CTM: `q 400 0 0 300 50 600 cm /Im1 Do Q` covers (50..450, 600..900).
    const photo: NamedOperator[] = [
      { operator: "save", operands: null },
      { operator: "transform", operands: { a: 400, b: 0, c: 0, d: 300, e: 50, f: 600 } },
      { operator: "paintImageXObject", operands: ["Im1", undefined] },
      { operator: "restore", operands: null },
    ];
    expect(marks([...photo, fill("#ffffff"), ...show("a")])).toEqual(["a:-"]);
    expect(marks([fill("#ffffff"), ...show("a"), ...photo])).toEqual(["a:paint"]);
  });

  it("🔴 white text over a box filled in a colour we do not convert is shown (review 06/11/2026, point 1)", () => {
    const unknown: NamedOperator = { operator: "setFillColourUnknown", operands: null };
    expect(marks([unknown, box(50, 650, 400, 750), fill("#ffffff"), ...show("a")])).toEqual(["a:-"]);
  });

  it("🔴 white text after a shading (`sh`, box unknown) is shown: the bias is « we publish »", () => {
    expect(marks([{ operator: "paintShading", operands: ["Sh1"] }, fill("#ffffff"), ...show("a")])).toEqual(["a:-"]);
    expect(marks([fill("#ffffff"), ...show("a"), { operator: "paintShading", operands: ["Sh1"] }])).toEqual([
      "a:paint",
    ]);
  });

  describe("what shelters white text is judged as the visible marks judge it (global split, finding 7, 12/12/2026)", () => {
    // One judgement of « painted » for the white-text shelter and the page's visible marks (`./pdf-visible-marks.ts`):
    // a fill or an image at opacity 0 shows nothing, and a painting shows only inside its clip. The page background
    // stays a shelter here (white text on a dark full-page background is seen), unlike a mark, which is no column.
    const save: NamedOperator = { operator: "save", operands: null };
    const restore: NamedOperator = { operator: "restore", operands: null };
    const opacity = (ca: number): NamedOperator => ({ operator: "setGState", operands: [[["ca", ca]]] });
    const clipTo = (x0: number, y0: number, x1: number, y1: number): NamedOperator => ({
      operator: "constructPath",
      operands: {
        paint: "endPath",
        clip: true,
        subpaths: [
          [
            { x: x0, y: y0 },
            { x: x1, y: y0 },
            { x: x1, y: y1 },
            { x: x0, y: y1 },
          ],
        ],
      },
    });
    const darkBox = [fill("#003366"), box(50, 650, 400, 750)];
    const shading: NamedOperator = { operator: "paintShading", operands: ["Sh1"] };
    const image: NamedOperator[] = [
      { operator: "transform", operands: { a: 400, b: 0, c: 0, d: 300, e: 50, f: 600 } },
      { operator: "paintImageXObject", operands: ["Im1", undefined] },
    ];

    it("🔴 a dark box or an image at opacity 0 shelters nothing; at 0.5 it does; `Q` restores the opacity", () => {
      // Failure value: « a:- », the white text published over a box nobody sees (the shelter's judgement until 12/12).
      expect(marks([save, opacity(0), ...darkBox, restore, fill("#ffffff"), ...show("a")])).toEqual(["a:paint"]);
      expect(marks([save, opacity(0), ...image, restore, fill("#ffffff"), ...show("a")])).toEqual(["a:paint"]);
      expect(marks([save, opacity(0), shading, restore, fill("#ffffff"), ...show("a")])).toEqual(["a:paint"]);
      expect(marks([save, opacity(0.5), ...darkBox, restore, fill("#ffffff"), ...show("a")])).toEqual(["a:-"]);
      expect(marks([save, opacity(0), restore, ...darkBox, fill("#ffffff"), ...show("a")])).toEqual(["a:-"]);
    });

    it("🔴 a dark box, an image or a shading shelters only inside its clip", () => {
      // Failure value: « a:- », the box's part cut away by its clip still sheltering the white text.
      expect(marks([save, clipTo(300, 300, 400, 400), ...darkBox, restore, fill("#ffffff"), ...show("a")])).toEqual([
        "a:paint",
      ]);
      expect(marks([save, clipTo(300, 300, 400, 400), ...image, restore, fill("#ffffff"), ...show("a")])).toEqual([
        "a:paint",
      ]);
      expect(marks([save, clipTo(300, 300, 400, 400), shading, restore, fill("#ffffff"), ...show("a")])).toEqual([
        "a:paint",
      ]);
      expect(marks([save, clipTo(90, 690, 200, 800), ...darkBox, restore, fill("#ffffff"), ...show("a")])).toEqual([
        "a:-",
      ]);
      expect(marks([save, clipTo(90, 690, 200, 800), shading, restore, fill("#ffffff"), ...show("a")])).toEqual([
        "a:-",
      ]);
    });
  });

  it("🔴 past the cap of shelter boxes, white text is NOT dropped: the bias is « we publish » (review 06/11/2026, point 13)", () => {
    const far = (i: number): NamedOperator => box(1000 + i, 5000, 1001 + i, 5001);
    const boxes = Array.from({ length: MAX_SHELTER_BOXES_PER_PAGE + 5 }, (_, i) => far(i));
    expect(marks([fill("#003366"), ...boxes, fill("#ffffff"), ...show("a")])).toEqual(["a:-"]);
    const few = Array.from({ length: 5 }, (_, i) => far(i));
    expect(marks([fill("#003366"), ...few, fill("#ffffff"), ...show("a")])).toEqual(["a:paint"]);
  });

  it("🔴 past the box tests a page may spend, its next white glyphs are NOT dropped: bounded work, bias « we publish » (counter-review of 11/12/2026)", () => {
    // Hostile page: B boxes under the box cap, then G white glyphs; each glyph tests every box (B × G before the cap).
    const boxCount = 10_000;
    const far = (i: number): NamedOperator => box(1000 + i, 5000, 1001 + i, 5001);
    const boxes = Array.from({ length: boxCount }, (_, i) => far(i));
    const tested = MAX_SHELTER_TESTS_PER_PAGE / boxCount;
    const glyphs = Array.from({ length: tested + 10 }, () => show("a")).flat();
    const seen = marks([fill("#003366"), ...boxes, fill("#ffffff"), ...glyphs]);
    // Failure value: every glyph "a:paint", all G tested against all B.
    expect(seen.filter((mark) => mark === "a:paint")).toHaveLength(tested);
    expect(seen.slice(tested)).toEqual(Array<string>(10).fill("a:-"));
  });

  it("🔴 white OUTLINE text (render mode 1 or 5) is shown, the stroke being visible (review 06/11/2026, point 2)", () => {
    const mode = (m: number): NamedOperator => ({ operator: "setTextRenderingMode", operands: [m] });
    expect(marks([fill("#ffffff"), mode(1), ...show("a")])).toEqual(["a:-"]);
    expect(marks([fill("#ffffff"), mode(5), ...show("a")])).toEqual(["a:-"]);
    expect(marks([fill("#ffffff"), mode(0), ...show("a")])).toEqual(["a:paint"]);
  });
});
