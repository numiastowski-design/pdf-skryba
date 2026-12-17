/** The alignment of a picture alone on its line, on measured boxes. NOT here: a real document
 *  (`./picture-alignment.fixtures.test.ts`). */
import { describe, expect, it } from "vitest";

import { pictureAlignment, type PicturePage } from "./picture-alignment";

// An A4 page, 72 pt margins: the text area runs from 72 to 523, its centre and the page's at 297.5.
const page = (texts: PicturePage["texts"] = [], pictures: PicturePage["pictures"] = []): PicturePage => ({
  texts,
  pictures,
  area: { left: 72, right: 523 },
  width: 595,
});
const box = (xMin: number, xMax: number, yMin = 700, yMax = 760) => ({ xMin, xMax, yMin, yMax });

describe("a picture alone on its line", () => {
  // FAILS WITH (17/12/2026): Error: Cannot find module './picture-alignment' imported from …/picture-alignment.test.ts —
  // the rule did not exist.
  it("at the right margin is set right", () => {
    // Failure value: undefined (left).
    expect(pictureAlignment(box(425, 523), page())).toBe("right");
  });

  it("centred on the text area is centred", () => {
    expect(pictureAlignment(box(247, 348), page())).toBe("center");
  });

  it("past the right margin, as a header logo drawn into the margin, is set right", () => {
    // `10-lpc` p1: the logo runs 465 to 562.4, the document's text area 49.6 to 523.6. Read inside the area, its right
    // gap is 0.
    // FAILS WITH (17/12/2026, the rule reading the box whole): AssertionError: expected undefined to be 'right'
    const area = { left: 49.6, right: 523.6 };
    expect(pictureAlignment(box(465, 562.4), { ...page(), area, width: 595.3 })).toBe("right");
  });

  it("at the left margin stays left (nothing written)", () => {
    expect(pictureAlignment(box(72, 170), page())).toBeUndefined();
  });

  it("as wide as the text area stays left: every distance is zero, a tie", () => {
    expect(pictureAlignment(box(72, 523), page())).toBeUndefined();
  });
});

describe("abstains (left)", () => {
  it("with text at its height: a picture beside text is not alone on its line", () => {
    // Failure value: "right".
    const beside = [{ xMin: 72, xMax: 300, yMin: 720, yMax: 732 }];
    expect(pictureAlignment(box(425, 523), page(beside))).toBeUndefined();
  });

  it("with another picture at its height: a row of logos is not a picture alone on its line", () => {
    // `31-Guide-Demarche-AAP` p1: five logos side by side, the last one set right, the third centred, the others left.
    // FAILS WITH (17/12/2026): AssertionError: expected 'right' to be undefined
    const neighbour = { xMin: 72, xMax: 170, yMin: 710, yMax: 750 };
    expect(pictureAlignment(box(425, 523), page([], [neighbour]))).toBeUndefined();
  });

  it("not with the same picture painted twice on its box, nor with itself in the page's pictures", () => {
    const picture = box(425, 523);
    expect(pictureAlignment(picture, page([], [picture, { ...picture }]))).toBe("right");
  });

  it("not with text only above or below it", () => {
    const around = [
      { xMin: 72, xMax: 300, yMin: 762, yMax: 774 },
      { xMin: 72, xMax: 300, yMin: 680, yMax: 698 },
    ];
    expect(pictureAlignment(box(425, 523), page(around))).toBe("right");
  });

  it("when the text area and the page disagree: two readings, else left", () => {
    // Text area 72..400 (a wide right margin): against it the picture is right, against the page (centre 297.5) centred.
    // Failure value: "right".
    expect(pictureAlignment(box(240, 360), { ...page(), area: { left: 200, right: 360 } })).toBeUndefined();
  });

  it("without a text area", () => {
    expect(pictureAlignment(box(425, 523), { ...page(), area: undefined })).toBeUndefined();
  });

  it("when the picture overflows the text area on both sides", () => {
    // A band past both margins: clipped to the text area, a tie. Failure value: "center", the page reading alone.
    expect(pictureAlignment(box(40, 560), page())).toBeUndefined();
  });
});
