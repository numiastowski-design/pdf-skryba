/**
 * An image placed anywhere in the IR tree is kept for upload (`pdf-page-figures.ts#placeDocumentImages`): an image
 * nested in a container the walk skipped would be referenced by the page and never sent. One case per IR block kind that
 * holds child blocks.
 */
import type { IRBlock } from "doc-ir";
import { describe, expect, it } from "vitest";

import { createExtractionCost } from "./extraction-cost";
import { createImageStore } from "./pdf-image-store";
import { findPageFigures } from "./pdf-page-figures";
import type { PdfSourcePage } from "./pdf-source";

const source = {
  // A page with no text and no size: no cover (`images/cover-crop.ts`) reads its pixels.
  width: 0,
  height: 0,
  runs: [],
  readImage: () => undefined,
  findImageReference: () => undefined,
  findImageFailure: () => undefined,
  findImageRefusal: () => undefined,
} as unknown as PdfSourcePage;

/** The store's images once the page places `wrap(image)`, the image read from one PNG-signed block picture. */
const keptWhenPlacedIn = (wrap: (image: IRBlock) => IRBlock): number => {
  const store = createImageStore();
  const figures = findPageFigures(store, createExtractionCost(), {
    source,
    blockImages: [
      { xMin: 0, xMax: 100, yMin: 0, yMax: 100, ref: "5R", name: "img_1", drawnWidth: 100, isArtifact: false },
    ],
    readEmbedded: () => ({
      bytes: Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 1, 2, 3),
      mimeType: "image/png",
      width: 1,
      height: 1,
    }),
    encodeBudget: { left: 1e9 },
  });
  const [image] = figures.candidates[0]!.read() ?? [];
  figures.place([wrap(image!)]);
  return store.images().length;
};

const paragraph: IRBlock = { kind: "paragraph", inlines: [{ text: "x" }] };

describe("an image nested in any container is kept for upload", () => {
  it("at the top level (the walk's base case)", () => {
    expect(keptWhenPlacedIn((image) => image)).toBe(1);
  });

  it("an image NOT placed is not kept (what the cases below would read if the walk missed it)", () => {
    expect(keptWhenPlacedIn(() => paragraph)).toBe(0);
  });

  it("in a table cell", () => {
    expect(keptWhenPlacedIn((image) => ({ kind: "table", rows: [{ cells: [{ blocks: [image] }] }] }))).toBe(1);
  });

  it("in a column", () => {
    expect(keptWhenPlacedIn((image) => ({ kind: "columns", cells: [[paragraph], [image]] }))).toBe(1);
  });

  it("in a list item", () => {
    expect(keptWhenPlacedIn((image) => ({ kind: "list", ordered: false, items: [[image]] }))).toBe(1);
  });

  it("🔴 in a footnote", () => {
    expect(keptWhenPlacedIn((image) => ({ kind: "footnote", id: "1", blocks: [image] }))).toBe(1);
  });

  it("🔴 in a section", () => {
    expect(keptWhenPlacedIn((image) => ({ kind: "section", title: "S", blocks: [paragraph, image] }))).toBe(1);
  });

  it("🔴 in a tab", () => {
    expect(
      keptWhenPlacedIn((image) => ({
        kind: "tabs",
        tabs: [
          { title: "A", blocks: [paragraph] },
          { title: "B", blocks: [image] },
        ],
      })),
    ).toBe(1);
  });

  it("🔴 two containers deep: a table in a section", () => {
    expect(
      keptWhenPlacedIn((image) => ({
        kind: "section",
        blocks: [{ kind: "table", rows: [{ cells: [{ blocks: [image] }] }] }],
      })),
    ).toBe(1);
  });
});

describe("a picture cut by its clip is encoded under the document's budget (review of 07/12/2026)", () => {
  it("past the budget, the placement is lost as too large, never encoded (failure value: an image placed)", () => {
    const pixels = { width: 4, height: 4, format: "rgb-24" as const, data: new Uint8Array(48) };
    const figures = findPageFigures(createImageStore(), createExtractionCost(), {
      source: { ...source, readImage: () => pixels },
      blockImages: [
        {
          ...{ xMin: 0, xMax: 100, yMin: 0, yMax: 100, ref: "5R", name: "img_1", drawnWidth: 50, isArtifact: false },
          crop: { left: 0, right: 0.5, top: 0, bottom: 1 },
        },
      ],
      readEmbedded: undefined,
      encodeBudget: { left: 10 },
    });
    expect(figures.candidates[0]!.read()).toBeUndefined();
    expect(figures.lost().places).toEqual([{ id: "5R", why: "too-large" }]);
  });
});
