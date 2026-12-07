/** The big whites (`./column-whites.ts`), through `findPageColumns`, on boxes. Units: points, y upwards, page 600 x 800.
 *  The newspaper `sd-2479793` p1 (06/12/2026): a sidebar down the whole left of the page, and on its right an article
 *  whose title runs over its two columns. Each case states its failure value. */
import { describe, expect, it } from "vitest";

import { whiteColumns, withWhites } from "./column-whites";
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
