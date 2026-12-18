/** A date or a range the paper cut at its own hyphen joins with nothing between; a hyphen that is no part of a number
 *  keeps the space (55-PA p7, p10, 18/12/2026). */
import { describe, expect, it } from "vitest";

import { joinsWithoutSpace } from "./cut-word";

describe("joinsWithoutSpace", () => {
  it("a date, a range, and a cut word as before", () => {
    // Failure value: false for the first two.
    expect(joinsWithoutSpace("Dashboard 2021-02-", "23 and Key Stats")).toBe(true);
    expect(joinsWithoutSpace("closed in 2021-", "2022 versus")).toBe(true);
    expect(joinsWithoutSpace("data manage-", "ment")).toBe(true);
  });

  it("never fabricates a figure: a dash set apart, a letter before it, a word after it", () => {
    expect(joinsWithoutSpace("Total -", "12,00")).toBe(false);
    expect(joinsWithoutSpace("12 -", "15")).toBe(false);
    expect(joinsWithoutSpace("AG-", "002.")).toBe(false);
    expect(joinsWithoutSpace("2021-", "versus")).toBe(false);
    expect(joinsWithoutSpace("2021", "2022")).toBe(false);
  });
});
