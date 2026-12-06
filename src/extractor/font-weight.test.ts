import { describe, expect, it } from "vitest";

import { classifyFontWeight } from "./font-weight";

/** The ONE « bold from the font » rule (decided 29/11/2026: the broader of the two rules the reader had). Before, a second
 *  rule here read `/bold/i` in the name only, and gave `Foo-Black`, `Foo-Heavy` « unknown ». */
describe("classifyFontWeight: the declared /FontWeight, then the name", () => {
  it("🔴 `Black` and `Heavy` in the name are bold", () => {
    expect(classifyFontWeight(undefined, "Arial-Black")).toBe("bold");
    expect(classifyFontWeight(undefined, "Foo-Heavy")).toBe("bold");
    expect(classifyFontWeight(undefined, "Foo-Black")).toBe("bold");
  });

  it("a declared /FontWeight of 700 is bold, whatever the name", () => {
    expect(classifyFontWeight(700, "Foo")).toBe("bold");
    expect(classifyFontWeight(600, "Foo")).toBe("bold");
    expect(classifyFontWeight(599, "Foo")).toBe("normal");
  });

  it("Helvetica is not bold: a base font with no weight in its name is regular", () => {
    expect(classifyFontWeight(undefined, "Helvetica")).toBe("normal");
    expect(classifyFontWeight(undefined, "BAAAAA+ArialMT")).toBe("normal");
  });

  it("the name rule catches the weights built on « bold », subset prefix or not", () => {
    expect(classifyFontWeight(undefined, "AAAAAA+Arial-BoldMT")).toBe("bold");
    expect(classifyFontWeight(undefined, "Helvetica-Bold")).toBe("bold");
    expect(classifyFontWeight(undefined, "Inter-SemiBold")).toBe("bold");
    expect(classifyFontWeight(undefined, "Foo-ExtraBold")).toBe("bold");
  });

  it("« Demi » is a bold weight: the newspaper sd-2479793 p1 sets its photo caption in FranklinGothic-Demi (06/12/2026)", () => {
    // Failure value: "unknown" (the caption published in roman, the page shows it bold).
    expect(classifyFontWeight(undefined, "FranklinGothic-Demi")).toBe("bold");
    expect(classifyFontWeight(undefined, "AAAAAA+Garamond-DemiBold")).toBe("bold");
    // A word that merely holds the letters is no weight.
    expect(classifyFontWeight(undefined, "AAAAAA+Demeter")).toBe("unknown");
  });

  it("ABSTENTION: a mute name that is no base font, or no name at all", () => {
    expect(classifyFontWeight(undefined, "AAAAAA+F1")).toBe("unknown");
    expect(classifyFontWeight(undefined, undefined)).toBe("unknown");
  });
});
