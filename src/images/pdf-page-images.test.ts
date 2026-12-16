/** The images' verdicts on a page's pictures (`./pdf-page-images.ts`), moved out of the table detector on 11/12/2026:
 *  a scan page with an invisible text layer, and a picture in a line (a marker) or a block. */
import { describe, expect, it } from "vitest";

import type { PdfSourcePage } from "../extractor/pdf-source";
import {
  createImageSignals,
  isOcrLayerPage,
  sortBarePageImages,
  sortTextPageImages,
  type PlacedImage,
} from "./pdf-page-images";

const box = (height: number): PlacedImage => ({
  name: "Im1",
  xMin: 0,
  xMax: 10,
  yMin: 0,
  yMax: height,
  drawnWidth: 10,
  isArtifact: false,
});
const page = {
  runs: [{ text: "Label", x: 12, y: 1, width: 30, fontSize: 4 }],
  findImageReference: () => "12 0 R",
  readImage: () => undefined,
  findImageFailure: () => undefined,
  findImageRefusal: () => undefined,
} as unknown as PdfSourcePage;

describe("isOcrLayerPage — a scan whose text is an invisible layer", () => {
  it("invisible text only, over one image covering the page; not with visible text, not over a small image", () => {
    expect(isOcrLayerPage({ visibleTextOps: 0, invisibleTextOps: 3, maxImageCoverage: 0.95 })).toBe(true);
    // Failure value: true on a page that shows its text.
    expect(isOcrLayerPage({ visibleTextOps: 1, invisibleTextOps: 3, maxImageCoverage: 0.95 })).toBe(false);
    expect(isOcrLayerPage({ visibleTextOps: 0, invisibleTextOps: 3, maxImageCoverage: 0.2 })).toBe(false);
  });
});

describe("sorting a page's pictures by their drawn height", () => {
  it("on a page with text: a picture taller than the body's ratio is a block, read later by its object", () => {
    const images = createImageSignals();
    sortTextPageImages(images, 0, page, [box(200), box(5)], 10);
    expect(images.blockImagesByPage.get(0)?.map((block) => block.ref)).toEqual(["12 0 R"]);
  });

  it("with no body size, nothing is sorted; on a page with no text, every picture is a block", () => {
    const images = createImageSignals();
    sortTextPageImages(images, 0, page, [box(200)], undefined);
    expect(images.blockImagesByPage.size).toBe(0);
    sortBarePageImages(images, 1, page, [box(5)]);
    // Failure value: the small picture tried as a marker on a page with no word to stand before.
    expect(images.blockImagesByPage.get(1)).toHaveLength(1);
  });
});

describe("a picture of a marker's height that no word follows on its line (16/12/2026)", () => {
  it("is a block: the marker rule could never place it", () => {
    // 14-policing p68, Figure 8's form strip (375 x 17 pt, body 12 pt) and 16-exactitude p1's footer logos: no word stands
    // to their right on their line, so the marker rule (`extractor/pdf-page-markers.ts`) placed them nowhere.
    // FAILS WITH (16/12/2026): AssertionError: Target cannot be null or undefined.
    const images = createImageSignals();
    const alone = { ...box(5), name: "Im2", yMin: 100, yMax: 105 };
    sortTextPageImages(images, 0, page, [box(5), alone], 10);
    expect(images.blockImagesByPage.get(0)).toHaveLength(1);
    expect(images.blockImagesByPage.get(0)?.[0]?.name).toBe("Im2");
  });
});

describe("a rule drawn as a picture, alone on its line (16/12/2026)", () => {
  /** 6 x 4 pixels, rgb: a white row, two rows of one coloured band, a white row (06-sshrcs p4's stripe under a heading,
   *  886 x 25 pixels: white rows and copies of one band). */
  const stripe = (): { width: number; height: number; format: "rgb-24"; data: number[] } => {
    const white = Array.from({ length: 18 }, () => 255);
    const band = [213, 209, 14, 213, 209, 14, 146, 178, 216, 146, 178, 216, 164, 26, 132, 164, 26, 132];
    return { width: 6, height: 4, format: "rgb-24", data: [...white, ...band, ...band, ...white] };
  };

  it("is no block: its rows are one band and its margin, it carries nothing a rule drawn as a stroke does not", () => {
    const images = createImageSignals();
    const banded = { ...page, readImage: () => stripe() } as unknown as PdfSourcePage;
    sortTextPageImages(images, 0, banded, [{ ...box(5), name: "Im3", yMin: 100, yMax: 105 }], 10);
    // FAILS WITH (16/12/2026): AssertionError: expected 1 to be +0
    // Failure value: the stripe published as a picture under each of 06-sshrcs' sixty headings.
    expect(images.blockImagesByPage.get(0)?.length ?? 0).toBe(0);
  });

  it("but a picture with words in its pixels is a block (14-policing p68's form strip: rows of many kinds)", () => {
    const images = createImageSignals();
    const drawn = stripe();
    drawn.data[20] = 0;
    const lettered = { ...page, readImage: () => drawn } as unknown as PdfSourcePage;
    sortTextPageImages(images, 0, lettered, [{ ...box(5), name: "Im4", yMin: 100, yMax: 105 }], 10);
    expect(images.blockImagesByPage.get(0)).toHaveLength(1);
  });
});
