/** The big whites (`./column-whites.ts`), through `findPageColumns`, on boxes. Units: points, y upwards, page 600 x 800.
 *  The newspaper `sd-2479793` p1 (06/12/2026): a sidebar down the whole left of the page, and on its right an article
 *  whose title runs over its two columns. Each case states its failure value. */
import { describe, expect, it } from "vitest";

import { boundedWhiteColumns, whiteColumns, withWhites } from "./column-whites";
import { findPageColumns, type ColumnText } from "./page-columns";

const PAGE = { xMin: 0, xMax: 600, yMin: 0, yMax: 800 };

/** `count` lines of text from `xMin` to `xMax`, the first baseline at `top`, `leading` apart, at `size`. */
function lines(xMin: number, xMax: number, top: number, count: number, size = 10, leading = 12): ColumnText[] {
  return Array.from({ length: count }, (_, index) => {
    const baseline = top - index * leading;
    return { xMin, xMax, yMin: baseline - 0.22 * size, yMax: baseline + 0.78 * size, baseline, fontSize: size };
  });
}
const columnsOf = (texts: ColumnText[]) =>
  findPageColumns({ page: PAGE, texts, marks: [], tables: [] }).columns.map((line) => Math.round(line.x));
/** The big whites alone, between the page's top and bottom: the full-width search would see the written spaces these
 *  boxes leave out. */
const whitesOf = (texts: ColumnText[]) =>
  whiteColumns(
    texts.map((text) => ({ ...text, kind: "text" as const })),
    [],
    PAGE,
    10,
    { left: 1e9 },
  ).map((line) => Math.round(line.x));

describe("the sweep keeps one white per height (L'Alouette `sd-2479793` p3 and p4, 07/12/2026)", () => {
  it("lines ending a hair apart do not open one copy of the same white each: both gutters are found", () => {
    // On the real page, justified lines ending at 193.7, 193.8, 193.9… reopened every white already held under a new
    // left edge: 1 005 whites at once past the cap of 1 000, and NO big white for the whole page (p3 lost its gutters
    // under the byline and under the photo's caption, p4 all its columns). Failure value: [] (1 014 whites open here).
    const page = { xMin: 0, xMax: 600, yMin: 0, yMax: 1800 };
    const line = (xMin: number, xMax: number, baseline: number) => ({
      xMin,
      xMax,
      yMin: baseline - 2.2,
      yMax: baseline + 7.8,
      baseline,
      fontSize: 10,
      kind: "text" as const,
    });
    const column = (xMin: number, xMax: (index: number) => number, top: number, count: number) =>
      Array.from({ length: count }, (_, index) => line(xMin, xMax(index), top - index * 12));
    const texts = [
      // The upper article: one line in four reaches 370, the three after it stop at 360.
      ...column(180, (index) => (index % 4 === 0 ? 370 : 360), 1750, 80),
      ...column(400, () => 580, 1750, 80),
      // The lower article: each justified line ends 0.1 pt past the one above it.
      ...column(180, (index) => 364 + index * 0.1, 760, 60),
      ...column(400, () => 580, 760, 60),
    ];
    const found = whiteColumns(texts, [{ top: 802, bottom: 770 }], page, 10, { left: 1e9 });
    expect(found.map((white) => [Math.round(white.x), Math.round(white.top), Math.round(white.bottom)])).toEqual([
      [385, 1758, 802],
      [385, 768, 50],
    ]);
  });

  it("a white is judged from its own left edge, not from a word's edge lower on the page: years 28 pt wide are no column", () => {
    // A CV's « FORMATION » block, real positions (page 595 x 842, 10 pt): five years from 70.9 to 99.3, their titles
    // from 141.7; lower, « LANGUES », then « Anglais » ending at 112.11 and « courant ». The white beside the years
    // starts at 99.3: its left side is 28.4 pt wide, under the 40 pt a side needs. A copy of that white reopened at
    // 112.11 measured the side as 41.2 pt and passed. Failure value: [[127, 357, 286]] (a column line between the
    // years and their titles: all the years piled in one cell, away from their titles).
    const page = { xMin: 0, xMax: 595.32, yMin: 0, yMax: 842.04 };
    const text = (xMin: number, xMax: number, baseline: number) => ({
      xMin,
      xMax,
      yMin: baseline - 2.2,
      yMax: baseline + 7.8,
      baseline,
      fontSize: 10,
      kind: "text" as const,
    });
    const years = [348.89, 336.77, 324.65, 312.41, 288.17];
    const titleEnds = [254.3, 265.0, 349.5, 453.6, 431.6];
    const texts = [
      text(70.94, 226.8, 367.61), // the block's heading
      ...years.map((baseline) => text(70.9, 99.3, baseline)),
      ...years.map((baseline, index) => text(141.7, titleEnds[index]!, baseline)),
      text(141.7, 373.7, 300.29), // a second title under the fourth year
      text(70.94, 120.0, 250.61), // « LANGUES »
      text(70.94, 112.11, 231.9), // « Anglais »
      text(115.7, 153.8, 231.9), // « courant »
    ];
    const found = whiteColumns(texts, [], page, 10, { left: 1e9 });
    expect(found.map((white) => [Math.round(white.x), Math.round(white.top), Math.round(white.bottom)])).toEqual([]);
  });
});

describe("a big white is a column where no full-width white opens one", () => {
  it("the whites alone find the two gutters of a page in columns (the witness the next cases differ from)", () => {
    expect(whitesOf([...lines(50, 250, 700, 20), ...lines(300, 500, 700, 20)])).toEqual([275]);
  });

  it("the article beside a sidebar: the white between its two columns, under its title, is a column", () => {
    const texts = [
      ...lines(20, 140, 760, 60),
      ...lines(180, 580, 740, 1, 20),
      ...lines(180, 370, 700, 40),
      ...lines(400, 580, 700, 40),
    ];
    // Failure value: [160] (the sidebar crosses every full-width white, so the article reads as one column).
    expect(columnsOf(texts)).toEqual([160, 385]);
  });

  it("a white of justified spaces is no column: the words after it do not start together", () => {
    const river = [0, 1, 2, 3].flatMap((index) => {
      const baseline = 700 - index * 12;
      const start = 330 + index * 7;
      return [
        { xMin: 50, xMax: 320, yMin: baseline - 2.2, yMax: baseline + 7.8, baseline, fontSize: 10 },
        { xMin: start, xMax: 500, yMin: baseline - 2.2, yMax: baseline + 7.8, baseline, fontSize: 10 },
      ];
    });
    // Failure value: [325] (four whites one under the other, wider than half a size).
    expect(whitesOf([...lines(50, 500, 740, 1), ...river, ...lines(50, 500, 640, 1)])).toEqual([]);
  });

  it("a bullet is no column: under 40 pt of text on its side", () => {
    const bullets = [...lines(50, 55, 700, 4), ...lines(70, 500, 700, 4)];
    // Failure value: [63] (the white between the bullets and their text).
    expect(whitesOf([...lines(50, 500, 740, 1), ...bullets, ...lines(50, 500, 640, 1)])).toEqual([]);
  });
});

describe("a big white that covers the pieces of a line at its x replaces them (the owner, 06/12/2026, `sd-5832532` p3)", () => {
  // The full-width search's left gutter in two pieces, 783-682 and 673-426; the big white at 208 runs 783-398.
  const pieces = [
    { x: 209, top: 783, bottom: 682 },
    { x: 209, top: 673, bottom: 426 },
    { x: 386, top: 783, bottom: 28 },
  ];
  const white = { x: 208, top: 783, bottom: 398, width: 6 };

  it("the white stands for the gutter, whole; the other lines stay", () => {
    // Failure value: the two pieces kept and the white dropped (the line « out a desk phone » between them read alone).
    expect(withWhites(pieces, [white], 10)).toEqual([
      { x: 208, top: 783, bottom: 398 },
      { x: 386, top: 783, bottom: 28 },
    ]);
  });

  it("a white that only meets a longer line at its x is dropped: the line stands", () => {
    expect(withWhites(pieces, [{ x: 386, top: 783, bottom: 475, width: 6 }], 10)).toEqual(pieces);
  });

  it("a white where no line stands is added", () => {
    expect(withWhites([], [white], 10)).toEqual([{ x: 208, top: 783, bottom: 398 }]);
  });
});

describe("a picture far under a gutter does not stop it: a horizontal white ends the columns first (the owner, 06/12/2026, `sd-5832532` p3)", () => {
  it("two columns, then three lines of white, then a photo across the gutter: the gutter is a column", () => {
    const photo = { xMin: 50, xMax: 400, yMin: 300, yMax: 420, kind: "image" as const };
    const texts = [...lines(50, 250, 700, 20), ...lines(300, 500, 700, 20)].map((text) => ({
      ...text,
      kind: "text" as const,
    }));
    // Failure value: [] (the white runs down to the photo, a picture stops it, so rule 4 refused it).
    expect(whiteColumns([...texts, photo], [], PAGE, 10, { left: 1e9 }).map((line) => Math.round(line.x))).toEqual([
      275,
    ]);
  });

  it("a photo right under the columns' last line still stops the white: a figure over the gutter", () => {
    const photo = { xMin: 50, xMax: 400, yMin: 300, yMax: 468, kind: "image" as const };
    const texts = [...lines(50, 250, 700, 20), ...lines(300, 500, 700, 20)].map((text) => ({
      ...text,
      kind: "text" as const,
    }));
    expect(whiteColumns([...texts, photo], [], PAGE, 10, { left: 1e9 })).toEqual([]);
  });
});

describe("a column's short last line is still in it (06/12/2026, `sd-5832532` p3: « their System Administrator. »)", () => {
  it("the line runs down to the short last line of the left column, though it stops far from the gutter", () => {
    const texts = [...lines(50, 250, 700, 20), ...lines(50, 120, 460, 1), ...lines(300, 500, 700, 20)].map((text) => ({
      ...text,
      kind: "text" as const,
    }));
    // Failure value: 470 (the bottom of the last full line: the short one stands beyond the side's reach).
    expect(whiteColumns(texts, [], PAGE, 10, { left: 1e9 }).map((line) => Math.round(line.bottom))).toEqual([458]);
  });
});

describe("a side of pictures only is no column: a picture beside a text is « picture | text » (booklet p9, 06/12/2026)", () => {
  it("a text with two logos on its right gives no column line", () => {
    const texts = lines(50, 450, 700, 20).map((text) => ({ ...text, kind: "text" as const }));
    const logos = [
      { xMin: 495, xMax: 585, yMin: 640, yMax: 680, kind: "image" as const },
      { xMin: 510, xMax: 580, yMin: 520, yMax: 590, kind: "image" as const },
    ];
    // Failure value: [473] (an image counted as a whole column of lines).
    expect(whiteColumns([...texts, ...logos], [], PAGE, 10, { left: 1e9 }).map((line) => Math.round(line.x))).toEqual(
      [],
    );
  });
});

describe("the newspaper's columns stand again (sd-2479793 p1, 06/12/2026)", () => {
  it("a line above the left column does not raise the gutter: only the column's foot reaches its short last line", () => {
    const texts = [...lines(50, 250, 700, 20), ...lines(50, 120, 760, 1), ...lines(300, 500, 700, 20)].map((text) => ({
      ...text,
      kind: "text" as const,
    }));
    // Failure value: 768 (the line above the column, as on the newspaper « Numéro 1 Mars 2009 » over its sidebar).
    expect(whiteColumns(texts, [], PAGE, 10, { left: 1e9 }).map((line) => Math.round(line.top))).toEqual([708]);
  });

  it("a photo with a column of text beyond it is a side: the gutter between the photo and the next column stands", () => {
    const texts = [...lines(50, 250, 700, 20), ...lines(450, 550, 700, 20)].map((text) => ({
      ...text,
      kind: "text" as const,
    }));
    const photo = { xMin: 300, xMax: 400, yMin: 520, yMax: 690, kind: "image" as const };
    // Failure value: no line near 425 (the photo's side refused as pictures only).
    expect(
      whiteColumns([...texts, photo], [], PAGE, 10, { left: 1e9 }).some((line) => Math.abs(line.x - 425) <= 10),
    ).toBe(true);
  });
});

describe("the sweep pays for what it compares (review of 06/12/2026)", () => {
  it("a stack of boxes under a row of tiny ones: every open white against every tall stretch is charged", () => {
    // 60 boxes stacked down one x range, each gap tall; 300 tiny boxes in a row above, each at its own x: 300 intervals,
    // each comparing about 60 open whites with about 60 stretches.
    const stack = Array.from({ length: 60 }, (_, index) => ({
      xMin: 100,
      xMax: 500,
      yMin: 700 - index * 11,
      yMax: 700 - index * 11 + 1,
      kind: "text" as const,
      baseline: 700 - index * 11,
      fontSize: 1,
    }));
    const row = Array.from({ length: 300 }, (_, index) => ({
      xMin: 100 + index,
      xMax: 100.5 + index,
      yMin: 790,
      yMax: 791,
      kind: "text" as const,
      baseline: 790,
      fontSize: 1,
    }));
    const budget = { left: 1e12 };
    whiteColumns([...stack, ...row], [], PAGE, 1, budget);
    // Failure value: about 1e5 charged (2 * active + open per interval) for about 1e6 comparisons.
    expect(1e12 - budget.left).toBeGreaterThanOrEqual(5e5);
  });
});

describe("the big whites draw on the page's work bound, not on one of their own (performance review, 08/12/2026)", () => {
  // The page of the case above: 60 boxes stacked, 300 tiny ones in a row; the big whites cost far more than the search.
  const box = (xMin: number, xMax: number, baseline: number): ColumnText => ({
    xMin,
    xMax,
    yMin: baseline,
    yMax: baseline + 1,
    baseline,
    fontSize: 1,
  });
  const texts = [
    ...Array.from({ length: 60 }, (_, index) => box(100, 500, 700 - index * 11)),
    ...Array.from({ length: 300 }, (_, index) => box(100 + index, 100.5 + index, 790)),
  ];
  const obstacles = texts.map((text) => ({ ...text, kind: "text" as const }));
  const whitesWork = (corridors: { top: number; bottom: number }[]): number => {
    const budget = { left: 1e12 };
    whiteColumns(obstacles, corridors, PAGE, 1, budget);
    return 1e12 - budget.left;
  };

  it("the work a page reports counts its big whites", () => {
    const { work, corridors } = findPageColumns({ page: PAGE, texts, marks: [], tables: [] });
    // Failure value: a work under the big whites' own (they were charged to a second bound, counted nowhere).
    expect(work).toBeGreaterThan(whitesWork(corridors));
  });

  it("they charge the budget they are given; past it there is no big white, and nothing is left", () => {
    const cost = whitesWork([]);
    const enough = { left: cost };
    boundedWhiteColumns(obstacles, [], PAGE, 1, enough);
    // Failure value: `cost` left (a budget of their own was charged).
    expect(enough.left).toBe(0);
    const short = { left: cost - 1 };
    expect(boundedWhiteColumns(obstacles, [], PAGE, 1, short)).toEqual([]);
    expect(short.left).toBe(0);
  });
});

describe("a side's line gaps are counted on the lines the line count sees (review, 08/12/2026)", () => {
  /** Four rows 25 pt apart (2.5 em), each side of the white in two segments, the second `drift` above the first. */
  const rows = (drift: number): ColumnText[] =>
    [0, 1, 2, 3].flatMap((row) => {
      const at = (xMin: number, xMax: number, baseline: number): ColumnText => ({
        xMin,
        xMax,
        yMin: baseline - 2.2,
        yMax: baseline + 7.8,
        baseline,
        fontSize: 10,
      });
      const baseline = 700 - row * 25;
      return [
        at(150, 275, baseline),
        at(277, 290, baseline + drift),
        at(310, 322, baseline),
        at(324, 450, baseline + drift),
      ];
    });

  it("two segments of one line, baselines 0.01 pt apart, add no zero gap: a form's rows stay no column", () => {
    // The control: one baseline per row, the rows 2.5 em apart are no column.
    expect(whitesOf(rows(0))).toEqual([]);
    // Failure value: [300] (the raw baselines gave gaps 0.01, 24.99, 0.01…: a median of 0.01, under the 2 em guard).
    expect(whitesOf(rows(0.01))).toEqual([]);
  });
});
