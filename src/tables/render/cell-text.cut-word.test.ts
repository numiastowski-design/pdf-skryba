/**
 * A word a narrow cell cut WITHOUT a hyphen is joined back when TWO readings agree (the owner, 10/12/2026):
 *  - the geometry: the upper line plus the FIRST letter of the lower one is wider than the cell's useful width (its
 *    width less the padding the table's cells keep from their rules), so nothing more could have stood on that line;
 *  - the document: the joined token appears elsewhere in the same PDF as one word.
 * Real case: road network guide orn p31, header « Mandatory » cut « Mandator / y » in a centred cell, « Mandatory »
 * 84 times whole in the document, « Mandator » nowhere else.
 */
import { describe, expect, it } from "vitest";

import { recomposeCellText, type CellBounds } from "./cell-text";
import type { Fragment } from "../../layout/geometry";

/** The glyphs of `text` spread evenly from `left` to `right`, on one baseline. */
const spread = (text: string, left: number, right: number, y: number): Fragment[] => {
  const width = (right - left) / text.length;
  return [...text].map((ch, i) => ({ text: ch, x: left + i * width, y, width, height: 12 }));
};

// orn p31: the cell between the rules at 266.57 and 336.67; the table's left-aligned cells start 5.12 to 5.19 pt in.
const MANDATORY_CELL: CellBounds = { left: 266.57, right: 336.67 };
const PADDING = 5.15;
const mandator = [...spread("Mandator", 274.6, 328.6, 649.8), ...spread("y", 298.3, 304.9, 636.0)];
const words = (...known: string[]) => {
  const set = new Set(known);
  return (token: string): boolean => set.has(token);
};
const texts = (fragments: Fragment[], bounds: CellBounds, padding: number, isWord: (t: string) => boolean) =>
  recomposeCellText(fragments, bounds, undefined, { padding, isDocumentWord: isWord }).map((line) => line.text);

describe("a word cut without a hyphen in a narrow cell (orn p31, 10/12/2026)", () => {
  it("🔴 « Mandator / y »: the « y » could not stand on the line, and « Mandatory » is a word of the document: one word", () => {
    expect(texts(mandator, MANDATORY_CELL, PADDING, words("Mandatory"))).toEqual(["Mandatory"]);
  });

  it("abstains when the document never writes the joined word: the geometry alone does not decide", () => {
    expect(texts(mandator, MANDATORY_CELL, PADDING, words("Mandate"))).toEqual(["Mandator", "y"]);
  });

  it("abstains without the padding: on the rule-to-rule width the « y » would have fitted", () => {
    expect(texts(mandator, MANDATORY_CELL, 0, words("Mandatory"))).toEqual(["Mandator", "y"]);
  });

  it("abstains when the first letter of the lower line would have fitted: Word broke at a space there", () => {
    const short = [...spread("Short", 280, 310, 649.8), ...spread("Name", 280, 312, 636.0)];
    expect(texts(short, MANDATORY_CELL, PADDING, words("ShortName"))).toEqual(["Short", "Name"]);
  });

  it("abstains when the upper line holds several words: only a single token can be a cut word (it stays a wrap, joined with its space)", () => {
    const two = [...spread("Is Mandator", 271.8, 331.4, 649.8), ...spread("y", 298.3, 304.9, 636.0)];
    expect(texts(two, MANDATORY_CELL, PADDING, words("Mandatory", "Is Mandatory"))).toEqual(["Is Mandator y"]);
  });

  it("🔴 an UPPERCASE end the hyphen-free rule J1 refuses (« ORN_AGENCY_TYPE_LIS / T », orn p32): one word", () => {
    const cell: CellBounds = { left: 100, right: 220 };
    const cut = [...spread("ORN_AGENCY_TYPE_LIS", 105.1, 213.4, 600), ...spread("T", 105.1, 112.4, 586)];
    expect(texts(cut, cell, PADDING, words("ORN_AGENCY_TYPE_LIST"))).toEqual(["ORN_AGENCY_TYPE_LIST"]);
  });
});
