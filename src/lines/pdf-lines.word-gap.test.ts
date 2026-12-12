/**
 * The word gap between two items of a line (`./pdf-lines.ts#separatorBefore`), measured 12/12/2026 on sd-3764044 p2, a
 * PowerPoint brochure set tight: « la » | « nationalité » are 1.06 pt apart at 10 pt (0.106 em), and were published
 * « lanationalité ».
 */

import { describe, expect, it } from "vitest";

import { separatorBefore } from "./pdf-lines";

const at = (text: string, x: number, width: number, fontSize: number) => ({ text, x, y: 100, width, fontSize });

describe("separatorBefore — the word gap", () => {
  it("two items of one size 0.106 em apart are two words: « la nationalité »", () => {
    expect(separatorBefore([at("la", 121.27, 8.14, 10), at("nationalité", 130.47, 45.88, 10)], 1)).toBe(" ");
  });

  it("two items of one size 0.08 em apart are one word (kerning, a run split)", () => {
    expect(separatorBefore([at("entr", 100, 20, 10), at("eprises", 120.8, 30, 10)], 1)).toBe("");
  });

  it("across a SIZE change the gap is read against the larger size at 0.15 em: a note letter « a » then « Awards » stays joined", () => {
    expect(separatorBefore([at("a", 5, 3, 6), at("Awards", 9.5, 30, 10)], 1)).toBe("");
  });
});
