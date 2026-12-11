/** A SOFT HYPHEN THE DOCUMENT WRITES (U+00AD) is not the mark a page-flow join writes for a cut word
 *  (`cut-words/cut-word.ts#CUT_MARK`, the same character). Inside a line it is invisible and goes; at the end of a line it
 *  is the hyphen of a cut word (06/12/2026: `a-quick-guide-to-the-4cs-map.pdf` p1 published « 10--‐20 minutes » for the
 *  document's « 10-⟨U+00AD⟩‐20 »). */
import { describe, expect, it } from "vitest";

import { linesFromGroups } from "./pdf-lines";

/** The soft hyphen, and the Unicode hyphen U+2010 that follows it in the document. */
const SHY = String.fromCharCode(0xad);
const HYPHEN = String.fromCharCode(0x2010);
const item = (text: string, x: number, y = 700) => ({ text, x, y, width: text.length * 5, fontSize: 10 });
const textOf = (texts: string[]): { text: string; runs: string } => {
  const [line] = linesFromGroups([texts.map((text, i) => item(text, 50 + i * 200))]);
  return { text: line!.text, runs: line!.runs.map((run) => run.text).join("") };
};

describe("a soft hyphen the document writes", () => {
  it("inside a line it is dropped, never turned into a hyphen", () => {
    // Failure value: the soft hyphen kept, then turned into « - » by the cut-word resolution: « (10--‐20 minutes ».
    const published = `segments (10-${HYPHEN}20 minutes in length)`;
    expect(textOf([`segments (10-${SHY}${HYPHEN}20 minutes in length)`])).toEqual({
      text: published,
      runs: published,
    });
  });

  it("at the end of a line it is the hyphen of a cut word", () => {
    expect(textOf([`the infor${SHY}`]).text).toBe("the infor-");
  });

  it("at the end of a line of several items, only the last item's counts", () => {
    expect(textOf([`infor${SHY}mal`, `and infor${SHY}`]).runs).toMatch(/^informal.*infor-$/u);
  });
});

describe("the end of a line, blanks after the soft hyphen", () => {
  it("a soft hyphen followed by blanks still ends the line: a hyphen, the blanks kept", () => {
    const [line] = linesFromGroups([[item(`the infor${SHY}  `, 50)]]);
    expect(line!.text.startsWith("the infor-")).toBe(true);
  });
});
