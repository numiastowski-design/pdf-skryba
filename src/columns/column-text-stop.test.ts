/** A line of text that stops a column line (`./column-text-stop.ts`), through `findPageColumns`, on boxes. Units: points,
 *  y upwards, page 595 x 842, body 10 pt on 11.3 pt (a line white of 1.3 pt). Each case states its failure value. */
import { describe, expect, it } from "vitest";

import type { Obstacle } from "./column-sides";
import { searchedWithStops, type SeeStretch } from "./column-text-stop";
import { OutOfWork } from "./column-work";
import { findPageColumns, type ColumnMark, type ColumnText, type Corridor } from "./page-columns";

const PAGE = { xMin: 0, xMax: 595, yMin: 0, yMax: 842 };
const LEADING = 11.3;
/** The box top of the first line of the columns, and the thin white the cases put over or under them. */
const COLUMNS_TOP = 712;
const THIN_WHITE = 7.6;

const line = (xMin: number, xMax: number, baseline: number): ColumnText => ({
  xMin,
  xMax,
  yMin: baseline - 2.2,
  yMax: baseline + 7.8,
  baseline,
  fontSize: 10,
});
/** `count` lines from `xMin` to `xMax`, the first one's box top at `top`. */
const lines = (xMin: number, xMax: number, top: number, count: number, leading = LEADING): ColumnText[] =>
  Array.from({ length: count }, (_, index) => line(xMin, xMax, top - 7.8 - index * leading));
/** Two columns of a catalogue: each a narrow column of numbers (one line in four) and a column of descriptions. */
const catalogue = (top: number, count: number): ColumnText[] => [
  ...lines(30, 45, top, Math.ceil(count / 4), 4 * LEADING),
  ...lines(60, 280, top, count),
  ...lines(314, 329, top, Math.ceil(count / 4), 4 * LEADING),
  ...lines(344, 568, top, count),
];
const masthead = lines(30, 568, 807.8, 3);
const footer = [line(250, 345, 50)];
/** A header straddling the gutter, its box bottom `white` above the columns. */
const header = (white: number, count = 1): ColumnText[] =>
  lines(157, 435, COLUMNS_TOP + white + 10 + (count - 1) * LEADING, count);
const gutter = (texts: ColumnText[], marks: ColumnMark[] = []): number[][] =>
  findPageColumns({ page: PAGE, texts, marks, tables: [] })
    .columns.filter((column) => Math.abs(column.x - 297) < 2)
    .map((column) => [Math.round(column.x), Math.round(column.top), Math.round(column.bottom)]);

describe("a line of text over two columns stops their line, it does not remove it", () => {
  it("a running header 7.6 pt over a catalogue's two columns (5.8 line whites): the gutter runs under it", () => {
    // Failure value: [] (the header crosses the gutter between two corridors: no column, the page read in rows).
    expect(gutter([...masthead, ...header(THIN_WHITE), ...catalogue(COLUMNS_TOP, 56), ...footer])).toEqual([
      [297, 712, 81],
    ]);
  });

  it("a header of two lines stops it the same way", () => {
    // Failure value: [].
    expect(gutter([...masthead, ...header(THIN_WHITE, 2), ...catalogue(COLUMNS_TOP, 56), ...footer])).toEqual([
      [297, 712, 81],
    ]);
  });

  it("a line of text 7.6 pt under the two columns stops their line too", () => {
    const caption = [line(157, 435, 80.5 - THIN_WHITE - 7.8)];
    // Failure value: [].
    expect(gutter([...masthead, ...catalogue(COLUMNS_TOP, 56), ...caption, ...footer])).toEqual([[297, 712, 81]]);
  });
});

describe("what a line of text over two columns does not stop", () => {
  it("a header at the body's line white (ratio 1) is a line of the text: no column", () => {
    // Failure value: [[297, 712, 81]] (every line over a gutter taken for a stop: a form's first row).
    expect(gutter([...masthead, ...header(LEADING - 10), ...catalogue(COLUMNS_TOP, 56), ...footer])).toEqual([]);
  });

  it("a line of text in the MIDDLE of two columns, 7.6 pt from each half: no column across it nor beside it", () => {
    const upper = catalogue(COLUMNS_TOP, 20);
    const upperBottom = COLUMNS_TOP - 19 * LEADING - 10;
    const crossing = lines(157, 435, upperBottom - THIN_WHITE, 1);
    const lower = catalogue(upperBottom - THIN_WHITE - 10 - THIN_WHITE, 30);
    // Failure value: two lines, one over and one under the crossing line (it stood for a title in both halves).
    expect(gutter([...masthead, ...upper, ...crossing, ...lower, ...footer])).toEqual([]);
  });

  it("a RULE 7.6 pt over the two columns, in place of the header: no column (written limit: an underlined header)", () => {
    const rule: ColumnMark = { kind: "stroke", xMin: 157, xMax: 435, yMin: 720.1, yMax: 720.1 };
    // Failure value: [[297, 712, 81]] (a drawn element taken for a stop).
    expect(gutter([...masthead, ...catalogue(COLUMNS_TOP, 56), ...footer], [rule])).toEqual([]);
  });

  it("a form: a first line over the whole width, then rows of two fields, all 25 pt apart: no column", () => {
    const rows = [...lines(30, 280, COLUMNS_TOP, 20, 25), ...lines(314, 568, COLUMNS_TOP, 20, 25)];
    const first = lines(30, 568, COLUMNS_TOP + 25, 1);
    // Failure value: [[297, 712, 227]] (the white under the first line, 15 pt as between the rows, taken for a stop).
    expect(gutter([...masthead, ...first, ...rows, ...footer])).toEqual([]);
  });

  it("fewer than three line whites on the page make no median: no stop", () => {
    const photo: ColumnMark = { kind: "image", xMin: 314, xMax: 568, yMin: 600, yMax: COLUMNS_TOP };
    const texts = [...header(THIN_WHITE), ...lines(30, 280, COLUMNS_TOP, 2)];
    // Failure value: one line at 297 (a white of any height taken for a stop when no median was measured).
    expect(gutter(texts, [photo])).toEqual([]);
  });
});

describe("which white cuts the slices, on the stretches the search shows", () => {
  // One slice between two corridors, 734 to 75; a header 729.6 to 719.6, the white under it down to 712, then two
  // columns left of 280 and right of 314.
  const corridors: Corridor[] = [
    { top: 842, bottom: 734 },
    { top: 75, bottom: 0 },
  ];
  const white: Corridor = { top: 719.6, bottom: 712 };
  const text = (xMin: number, xMax: number, baseline: number): Obstacle => ({
    ...line(xMin, xMax, baseline),
    kind: "text",
  });
  const head = text(157, 435, 721.8);
  const body = [...lines(30, 280, 712, 56), ...lines(314, 568, 712, 56)].map((box) => ({
    ...box,
    kind: "text" as const,
  }));
  /** The corridors of each search, when the search shows `stretch` under `crossing` at the gutter (280, 314). */
  const searches = (stretch: Corridor, crossing: Obstacle[], spaces: Obstacle[] = []): Corridor[][] => {
    const seen: Corridor[][] = [];
    const search = (cut: readonly Corridor[], see?: SeeStretch): void => {
      seen.push([...cut]);
      see?.(stretch, crossing, 280, 314);
    };
    const scene = {
      whites: [white],
      corridors,
      visible: [head, ...body],
      spaces: new Set(spaces),
      emPt: 10,
      minWhite: 2.6,
      maxCorridors: 200,
    };
    searchedWithStops(search, scene, { left: 1e9 });
    return seen;
  };

  it("a candidate free from the header's white down to the corridor: searched again, the white among the corridors", () => {
    expect(searches({ top: 719.6, bottom: 0 }, [head])).toEqual([corridors, [corridors[0], white, corridors[1]]]);
  });

  it("a candidate cut before the corridor (a gap between two words of the first line) starts no second search", () => {
    // Failure value: two searches (the white under any line of text over a gap taken for a stop).
    expect(searches({ top: 719.6, bottom: 700.7 }, [head])).toEqual([corridors]);
  });

  it("a candidate free over the white alone, a word right under it, reaches no OTHER white: no second search", () => {
    const under = text(260, 300, 704.2);
    // Failure value: two searches (the white found again as the thin white the candidate runs to: a paragraph white
    // promoted at a gap of 0.4 pt between two words, 11 of the 29 of a dense page).
    expect(searches({ top: 719.6, bottom: 712 }, [head, under])).toEqual([corridors]);
  });

  it("a written space of the header over the candidate stops it as its text does; a drawn element does not", () => {
    const space: Obstacle = { xMin: 280, xMax: 314, yMin: 719.6, yMax: 729.6, kind: "other" };
    // Failure value: one search (the space, not visible, read as a drawn element).
    expect(searches({ top: 719.6, bottom: 0 }, [space], [space])).toHaveLength(2);
    expect(searches({ top: 719.6, bottom: 0 }, [space])).toHaveLength(1);
  });
});

describe("the corridors and the stopping whites together stay under the corridors' bound (security review, 08/12/2026)", () => {
  // A pile of headers 7.6 pt apart over two columns, each straddling the gutter (280, 314): every white under a
  // header stops the candidate. Two corridors around them.
  const text = (xMin: number, xMax: number, baseline: number): Obstacle => ({
    ...line(xMin, xMax, baseline),
    kind: "text",
  });
  const body = [...lines(30, 280, 712, 56), ...lines(314, 568, 712, 56)].map((box) => ({
    ...box,
    kind: "text" as const,
  }));
  /** The corridors of the last search, with `count` stopping whites and a bound of 200 corridors. */
  const lastSearch = (count: number): Corridor[] => {
    const heads = Array.from({ length: count }, (_, index) => text(157, 435, 721.8 + index * 17.6));
    const whites = heads.map((head) => ({ top: head.yMin, bottom: head.yMin - THIN_WHITE }));
    const corridors: Corridor[] = [
      { top: 9000, bottom: 8000 },
      { top: 75, bottom: 0 },
    ];
    let last: Corridor[] = [];
    const search = (cut: readonly Corridor[], see?: SeeStretch): void => {
      last = [...cut];
      heads.forEach((head) => see?.({ top: head.yMin, bottom: 0 }, [head], 280, 314));
    };
    const scene = {
      whites,
      corridors,
      visible: [...heads, ...body],
      spaces: new Set<Obstacle>(),
      emPt: 10,
      minWhite: 2.6,
      maxCorridors: 200,
    };
    searchedWithStops(search, scene, { left: 1e9 });
    return last;
  };

  it("198 stopping whites and two corridors: searched again on the 200", () => {
    expect(lastSearch(198)).toHaveLength(200);
  });

  it("199 stopping whites and two corridors, 201 in all: the page is past its bounds, no second search", () => {
    // Failure value: no throw, a second search on 201 corridors (the bound held for the page's corridors only).
    expect(() => lastSearch(199)).toThrow(OutOfWork);
  });
});

describe("the whites of a dense page are judged within the work bound (performance review, 08/12/2026)", () => {
  // Two columns of 300 lines, five words a line, their edges ragged by eighths of 3 pt; a paragraph white of 5 pt
  // every ten lines, across both columns: thin whites, judged at every gap between two words.
  const LINES = 300;
  const PAGE_TOP = 3600;
  const word = (column: number, index: number, k: number): ColumnText => {
    const top = PAGE_TOP - 20 - index * LEADING - Math.floor(index / 10) * 5;
    const xMin = column + k * 50 + (((index * 5 + k * 3) % 8) / 8) * 3;
    return line(xMin, xMin + 44 + (((index * 3 + k) % 7) / 7) * 3, top - 7.8);
  };
  const dense = [30, 314].flatMap((column) =>
    Array.from({ length: LINES }, (_, index) => [0, 1, 2, 3, 4].map((k) => word(column, index, k))).flat(),
  );

  it("two columns of 300 lines with 29 paragraph whites keep their gutter, under a quarter of the work bound", () => {
    const found = findPageColumns({
      page: { xMin: 0, xMax: 595, yMin: 0, yMax: PAGE_TOP },
      texts: dense,
      marks: [],
      tables: [],
    });
    // Failure value: [] and no work count (every paragraph white judged again at every interval, each time over
    // every box of the page: past the bound, the page lost its columns). Measured 08/12/2026: 3 140 826 units.
    expect(found.columns.map((column) => Math.round(column.x))).toEqual([297]);
    expect(found.work).toBeLessThan(5_000_000);
  });
});
