/** `imageOpacityOf`: which pictures are opaque through and through, for the covers (`./glyph-covers.ts`). */
import { describe, expect, it } from "vitest";

import type { PdfObjectsDocument } from "./pdf-objects/document";
import type { PdfDictionary, PdfValue } from "./pdf-objects/objects";
import { imageOpacityOf } from "./pdf-image-opacity";

const name = (value: string): PdfValue => ({ kind: "name", value });
const number = (value: number): PdfValue => ({ kind: "number", value });
const image = (entries: [string, PdfValue][]): PdfValue => ({
  kind: "stream",
  dictionary: new Map<string, PdfValue>([["Subtype", name("Image")], ...entries]),
  start: 0,
  length: 0,
});
/** A document whose values are all direct. */
const doc = {
  resolve: (value: PdfValue | undefined) => value,
  resolveDictionary: (value: PdfValue | undefined) => (value?.kind === "dict" ? value.entries : undefined),
} as unknown as PdfObjectsDocument;
const resourcesWith = (pictures: Record<string, PdfValue>): PdfDictionary =>
  new Map<string, PdfValue>([["XObject", { kind: "dict", entries: new Map(Object.entries(pictures)) }]]);

describe("imageOpacityOf", () => {
  const resources = resourcesWith({
    Plain: image([["Width", number(10)]]),
    Soft: image([["SMask", number(5)]]),
    SoftNone: image([["SMask", name("None")]]),
    Keyed: image([["Mask", { kind: "array", items: [number(0), number(0)] }]]),
    Jpx: image([["SMaskInData", number(1)]]),
    JpxIgnored: image([["SMaskInData", number(0)]]),
    Layered: image([["OC", { kind: "dict", entries: new Map() }]]),
    Stencil: image([["ImageMask", { kind: "bool", value: true }]]),
  });
  const opaque = imageOpacityOf(doc);

  it("a picture with no mask of any kind is opaque", () => {
    expect(opaque(["Plain", resources])).toBe(true);
    expect(opaque(["SoftNone", resources])).toBe(true);
    expect(opaque(["JpxIgnored", resources])).toBe(true);
  });

  it("a soft mask, a mask, a JPEG 2000 alpha, a layer or a stencil may let the backdrop through", () => {
    for (const picture of ["Soft", "Keyed", "Jpx", "Layered", "Stencil"])
      expect(opaque([picture, resources]), picture).toBe(false);
  });

  it("what it cannot find is not opaque", () => {
    expect(opaque(["Missing", resources])).toBe(false);
    expect(opaque(["Plain", undefined])).toBe(false);
    expect(opaque("Plain")).toBe(false);
  });
});
