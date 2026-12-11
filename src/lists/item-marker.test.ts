/** The marker that opens an item on a line read in bands (`./item-marker.ts#findItemMarker`), moved from the page plan on
 *  11/12/2026: what opens an item is the lists' to say. */
import { describe, expect, it } from "vitest";

import { findItemMarker } from "./item-marker";

const run = (text: string, x: number, width: number, fontSize = 10) => ({ text, x, width, fontSize });

describe("findItemMarker — a lone marker, then a blank of one em at least", () => {
  it("a lot number of up to four digits, or a bullet, stood one em or more from its text", () => {
    // Failure value: undefined, the catalogue's lot numbers missed.
    expect(findItemMarker([run("1234", 50, 20), run("Lot text", 80, 100)])?.text).toBe("1234");
    expect(findItemMarker([run("–", 50, 5), run("text", 65, 40)])?.text).toBe("–");
  });

  it("not a word space, not five digits, not a word, not a lone fragment", () => {
    expect(findItemMarker([run("12", 50, 10), run("text", 63, 40)])).toBeUndefined();
    expect(findItemMarker([run("12345", 50, 25), run("text", 90, 40)])).toBeUndefined();
    expect(findItemMarker([run("Lot", 50, 15), run("text", 90, 40)])).toBeUndefined();
    expect(findItemMarker([run("1.", 50, 10)])).toBeUndefined();
  });
});
