import { describe, expect, it } from "vitest";

import { HANGING_INDENT_LIST } from "./hanging-indent-list";

const refuses = (cellTexts: string[][]): boolean => HANGING_INDENT_LIST.refuses({ cellTexts });

describe("family « hanging-indent list »", () => {
  it("refuses two columns whose first holds lone markers, a wrapped line's first cell empty", () => {
    expect(
      refuses([
        ["→", "Telephone"],
        ["→", "Email address"],
        ["", "wrapped"],
        ["→", "Questionnaire"],
      ]),
    ).toBe(true);
    expect(
      refuses([
        ["1.", "Reports with three"],
        ["2.", "Reports with four"],
      ]),
    ).toBe(true);
  });

  it("keeps a grid whose first column holds a word, a dash, or one marker only", () => {
    expect(
      refuses([
        ["→", "a"],
        ["Total", "b"],
      ]),
    ).toBe(false);
    expect(
      refuses([
        ["-", "a"],
        ["-", "b"],
      ]),
    ).toBe(false);
    expect(
      refuses([
        ["→", "a"],
        ["", "b"],
      ]),
    ).toBe(false);
  });

  it("keeps three columns, and a marker with no text beside it", () => {
    expect(
      refuses([
        ["•", "a", "1"],
        ["•", "b", "2"],
      ]),
    ).toBe(false);
    expect(
      refuses([
        ["•", "a"],
        ["•", ""],
      ]),
    ).toBe(false);
  });
});
