/** Whether a document is an article (`./pdf-article-verdict.ts`), on hand-made pages: the share of its words standing
 *  in columns of prose. Each case states its failure value. */
import { describe, expect, it } from "vitest";

import { articleShare, isArticleDocument } from "./pdf-article-verdict";
import type { PdfSourcePage } from "../extractor/pdf-source";

const SIZE = 9;
const run = (x: number, y: number, width: number) =>
  ({ text: "word", x, y, width, fontSize: SIZE, isRotated: false }) as PdfSourcePage["runs"][number];
/** `count` lines from `x`, `width` wide, the first baseline at `top`, 11 pt apart; a `short` last line. */
const column = (x: number, width: number, count: number, top = 700) =>
  Array.from({ length: count }, (_, index) => run(x, top - index * 11, index === count - 1 ? width / 2 : width));
const lineAt = (x: number, top = 708, bottom = 370) => ({ x, top, bottom });

describe("articleShare: the words of a document that stand in columns of prose", () => {
  it("two columns of full lines: every word", () => {
    const page = { runs: [...column(50, 200, 30), ...column(270, 200, 30)], columns: [lineAt(260)] };
    // Failure value: 0 (no column judged prose).
    expect(articleShare([page])).toBe(1);
  });

  it("labels of every length beside short values: none", () => {
    const labels = [120, 40, 75, 30, 150, 55, 90, 35, 110, 60].map((width, index) => run(50, 700 - index * 11, width));
    const values = labels.map((label) => run(270, label.y, 60));
    // Failure value: 1 (rows of a table read as an article).
    expect(articleShare([{ runs: [...labels, ...values], columns: [lineAt(260)] }])).toBe(0);
  });

  it("three columns, the middle one starting lower: the prose is read on the column next to the line", () => {
    const runs = [...column(50, 150, 30), ...column(220, 150, 18, 568), ...column(390, 150, 30)];
    const page = { runs, columns: [lineAt(210), lineAt(380)] };
    // Failure value: under 1 (the left of the second line measured from the page's left edge: the first column's
    // lines end far from the line, the side is no prose, and the third column is lost).
    expect(articleShare([page])).toBe(1);
  });

  it("two columns of short items that fill their own width: none (a line of prose is ten font sizes long)", () => {
    const page = { runs: [...column(50, 30, 12), ...column(120, 30, 12)], columns: [lineAt(100)] };
    // Failure value: 1 (the quantities and unit prices of an invoice read as two columns of prose).
    expect(articleShare([page])).toBe(0);
  });

  it("the whole document decides: a page of plain text weighs as much as its words", () => {
    const article = { runs: [...column(50, 200, 30), ...column(270, 200, 30)], columns: [lineAt(260)] };
    const plain = { runs: column(50, 420, 20), columns: [] };
    // 60 words of 80 stand in columns of prose. Failure value: 1 (pages without a column left out).
    expect(articleShare([article, plain])).toBeCloseTo(0.75, 5);
    expect(isArticleDocument([article, plain])).toBe(true);
    expect(
      isArticleDocument(
        [plain, plain, plain, article].map((page, index) =>
          index < 3 ? { ...plain, runs: column(50, 420, 60) } : page,
        ),
      ),
    ).toBe(false);
  });
});
