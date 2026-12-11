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
