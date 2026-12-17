/** The page as it is DISPLAYED: a page with `/Rotate` is read in the frame a viewer shows it in (17/12/2026). */
import { describe, expect, it } from "vitest";

import type { Matrix2D } from "doc-ir/internal";
import type { PdfOperator } from "./pdf-ops";
import { displayFrameOf, linksInDisplayFrame, operatorsInDisplayFrame } from "./page-rotation";

const apply = (m: Matrix2D, x: number, y: number): [number, number] => [
  m.a * x + m.c * y + m.e,
  m.b * x + m.d * y + m.f,
];

/** The A4 page of `47-GrandSoissons` p29, `/Rotate 90`. */
const A4 = [0, 0, 595.28, 841.89] as const;

describe("displayFrameOf", () => {
  it("an upright page keeps its box and gets no matrix", () => {
    const frame = displayFrameOf({ visibleBox: [10, 20, 600, 800], rotation: 0 });
    expect(frame.matrix).toBeUndefined();
    expect(frame.view).toEqual([10, 20, 600, 800]);
  });

  it("/Rotate 90: the box turns landscape, the user top-left shows at the top right (47-GrandSoissons p29)", () => {
    // FAILS WITH (17/12/2026): Cannot find module './page-rotation' (the page was read unrotated: its whole body was
    // rotated text, left out of the table detection).
    const frame = displayFrameOf({ visibleBox: A4, rotation: 90 });
    expect(frame.view).toEqual([0, 0, 841.89, 595.28]);
    // « Edité le » at user (151.7, 703.1) is read at the top right of the shown page; « Caisse des dépôts » at user
    // (551.2, 56.7) at its bottom left.
    const [ex, ey] = apply(frame.matrix!, 151.7, 703.1);
    expect(ex).toBeCloseTo(703.1);
    expect(ey).toBeCloseTo(595.28 - 151.7);
    const [cx, cy] = apply(frame.matrix!, 551.2, 56.7);
    expect(cx).toBeCloseTo(56.7);
    expect(cy).toBeCloseTo(595.28 - 551.2);
  });

  it("/Rotate 180 and 270 map the view's corners onto the shown box", () => {
    const half = displayFrameOf({ visibleBox: [0, 0, 100, 200], rotation: 180 });
    expect(half.view).toEqual([0, 0, 100, 200]);
    expect(apply(half.matrix!, 0, 0)).toEqual([100, 200]);
    const three = displayFrameOf({ visibleBox: [0, 0, 100, 200], rotation: 270 });
    expect(three.view).toEqual([0, 0, 200, 100]);
    // A quarter turn the other way: the user top edge shows on the left.
    expect(apply(three.matrix!, 0, 200)).toEqual([0, 0]);
    expect(apply(three.matrix!, 100, 0)).toEqual([200, 100]);
  });

  it("a view that does not start at the origin is shown from the origin", () => {
    const frame = displayFrameOf({ visibleBox: [50, 30, 150, 230], rotation: 90 });
    expect(frame.view).toEqual([0, 0, 200, 100]);
    expect(apply(frame.matrix!, 50, 30)).toEqual([0, 100]);
    expect(apply(frame.matrix!, 150, 230)).toEqual([200, 0]);
  });
});

describe("operatorsInDisplayFrame", () => {
  const ops: PdfOperator[] = [{ operator: "save", operands: [] }];

  it("an upright page's operators are the same array", () => {
    expect(operatorsInDisplayFrame(displayFrameOf({ visibleBox: A4, rotation: 0 }), ops)).toBe(ops);
  });

  it("a turned page's operators open on the turn, as a `transform` every reader composes", () => {
    const frame = displayFrameOf({ visibleBox: A4, rotation: 90 });
    const turned = operatorsInDisplayFrame(frame, ops);
    expect(turned).toEqual([{ operator: "transform", operands: frame.matrix }, ...ops]);
  });
});

describe("linksInDisplayFrame", () => {
  it("a link's rectangle is turned with the page, corners normalised", () => {
    const frame = displayFrameOf({ visibleBox: A4, rotation: 90 });
    const [link] = linksInDisplayFrame(frame, [{ url: "https://example.com/", rect: [100, 50, 110, 150] }]);
    expect(link!.url).toBe("https://example.com/");
    const r = link!.rect.map((value) => Math.round(value * 100) / 100);
    expect(r).toEqual([50, 485.28, 150, 495.28]);
  });

  it("an upright page's links are the same array", () => {
    const links = [{ url: "https://example.com/", rect: [1, 2, 3, 4] as [number, number, number, number] }];
    expect(linksInDisplayFrame(displayFrameOf({ visibleBox: A4, rotation: 0 }), links)).toBe(links);
  });
});
