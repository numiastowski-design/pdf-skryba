import { describe, expect, it } from "vitest";

import { formsHeadingBlock as formsBlock } from "./pdf-heading-blocks";
import type { Line } from "../model";
import { paragraphsFromLines } from "../paragraphs";

/** A line as the paragraph builder reads it; only text, baseline, size, weight and edges matter here. */
const line = (text: string, y: number, fontSize: number, left: number, right: number, isBold = true): Line => ({
  y,
  fontSize,
  text,
  runs: [{ text, isBold }],
  left,
  right,
  firstWordWidth: 0,
  maxInnerGap: 0,
});

/** Heading sizes on the festival cover's page: anything above its 11 pt body. */
const isHeadingSize = (size: number): boolean => size > 11;

/** The gap ratio `formsBlock` is handed, a value of this test (the paragraphs' own rule stays in their module since
 *  11/12/2026; its value then, 2.2). */
const GAP_RATIO = 2.2;
const formsHeadingBlock = (a: Line, b: Line, isHeading: (size: number) => boolean): boolean =>
  formsBlock(a, b, isHeading, GAP_RATIO);

describe("formsHeadingBlock (01/12/2026)", () => {
  it("🔴 two heading lines of one size and weight, flush RIGHT, one line apart, are one block", () => {
    // The cover's edition block: both lines end at 173.8.
    expect(
      formsHeadingBlock(
        line("NEUVIÈME", 521.2, 14.02, 120.1, 173.8),
        line("ÉPISODE", 506.6, 14.02, 127.9, 173.8),
        isHeadingSize,
      ),
    ).toBe(true);
  });

  it("🔴 two heading lines of one size and weight, CENTRED on each other, are one block", () => {
    // The badge's centre: both centred at 388.3.
    expect(
      formsHeadingBlock(
        line("ENTRÉE", 70.4, 15.53, 372.8, 403.8),
        line("LIBRE", 57.5, 15.53, 376.5, 400.1),
        isHeadingSize,
      ),
    ).toBe(true);
  });

  it("does not join body text: a short last line and the next paragraph stay apart", () => {
    expect(formsHeadingBlock(line("fin.", 680, 10, 72, 110), line("Suite", 668, 10, 72, 500), isHeadingSize)).toBe(
      false,
    );
  });

  it("does not join two sizes, two weights, lines on no common edge, or lines too far apart", () => {
    const top = line("NEUVIÈME", 521.2, 14.02, 120.1, 173.8);
    expect(formsHeadingBlock(top, line("ÉPISODE", 506.6, 15, 127.9, 173.8), isHeadingSize)).toBe(false);
    expect(formsHeadingBlock(top, line("ÉPISODE", 506.6, 14.02, 127.9, 173.8, false), isHeadingSize)).toBe(false);
    expect(formsHeadingBlock(top, line("ÉPISODE", 506.6, 14.02, 140, 190), isHeadingSize)).toBe(false);
    expect(formsHeadingBlock(top, line("ÉPISODE", 450, 14.02, 127.9, 173.8), isHeadingSize)).toBe(false);
  });
});

describe("a numbered heading whose second line hangs under its text (55-PA p20, 17/12/2026)", () => {
  // « 4.10<tab>Disclosures Made Pursuant to Paragraph » 72.0 → 472.1, its text from 102.98; « 8(2)(e) of the Privacy
  // Act » 93.6 → 312.6, both 18 pt and bold, 20.6 pt apart.
  const first = {
    ...line("4.10 Disclosures Made Pursuant to Paragraph", 505.4, 18, 72, 472.1),
    lead: { text: "4.10", nextLeft: 102.98 },
  };
  const second = line("8(2)(e) of the Privacy Act", 484.8, 18, 93.6, 312.6);

  it("🔴 the second line, starting past the number and not past its text, continues the heading", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected false to be true // Object.is equality
    expect(formsHeadingBlock(first, second, isHeadingSize)).toBe(true);
  });

  it("does not join a line past the heading's text, a heading with no number, or one that starts left of its number", () => {
    // Failure value: true.
    expect(formsHeadingBlock(first, line("8(2)(e) of the Privacy Act", 484.8, 18, 120, 312.6), isHeadingSize)).toBe(
      false,
    );
    const unnumbered = { ...first, lead: { text: "Disclosures", nextLeft: 102.98 } };
    expect(formsHeadingBlock(unnumbered, second, isHeadingSize)).toBe(false);
    expect(formsHeadingBlock(first, line("8(2)(e) of the Privacy Act", 484.8, 18, 60, 312.6), isHeadingSize)).toBe(
      false,
    );
  });
});

describe("a heading block in the paragraphs (01/12/2026, the owner: « one heading, a line break inside »)", () => {
  it("🔴 comes out as ONE heading whose two lines are kept, joined by a line break", () => {
    const wide = { ...line("ÉCRIVAINS", 489.8, 61.4, 226.3, 394.8), firstWordWidth: 168 };
    const lines = [
      wide,
      { ...line("NEUVIÈME", 470, 14.02, 120.1, 173.8), firstWordWidth: 53 },
      { ...line("ÉPISODE", 455.4, 14.02, 127.9, 173.8), firstWordWidth: 46 },
    ];
    const blocks = paragraphsFromLines(lines, (size) => (size > 11 ? 1 : undefined));
    const texts = blocks.map((block) =>
      "inlines" in block ? block.inlines.map((inline) => inline.text).join("") : "",
    );
    expect(texts).toEqual(["ÉCRIVAINS", "NEUVIÈME\nÉPISODE"]);
  });
});
