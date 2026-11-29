import { describe, expect, it } from "vitest";
import { formatReferenceKey } from "./objects";

describe("refKey: the one text form of an object reference", () => {
  it("is `<num>R` when the generation is 0", () => {
    expect(formatReferenceKey({ objectNumber: 12, generationNumber: 0 })).toBe("12R");
  });
  it("is `<num>R<gen>` when the generation is not 0", () => {
    expect(formatReferenceKey({ objectNumber: 12, generationNumber: 3 })).toBe("12R3");
  });
});
