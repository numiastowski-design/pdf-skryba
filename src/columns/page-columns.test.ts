/** The page columns (`./page-columns.ts`) on boxes, one rule per case. Units: points, y upwards, page 600 x 800.
 *  Each case states its failure value. */
import { describe, expect, it, vi } from "vitest";

import { findPageColumns, MAX_COLUMN_OBSTACLES, type ColumnMark, type ColumnText } from "./page-columns";

const PAGE = { xMin: 0, xMax: 600, yMin: 0, yMax: 800 };

/** `count` lines of text from `xMin` to `xMax`, the first baseline at `top`, `leading` apart, at `size`. */
function lines(xMin: number, xMax: number, top: number, count: number, size = 10, leading = 12): ColumnText[] {
  return Array.from({ length: count }, (_, index) => {
    const baseline = top - index * leading;
    return { xMin, xMax, yMin: baseline - 0.22 * size, yMax: baseline + 0.78 * size, baseline, fontSize: size };
  });
}
const mark = (kind: ColumnMark["kind"], xMin: number, yMin: number, xMax: number, yMax: number): ColumnMark => ({
  kind,
  xMin,
  yMin,
  xMax,
  yMax,
});
const xs = (texts: ColumnText[], marks: ColumnMark[] = [], tables: ColumnMark[] = []) =>
  findPageColumns({ page: PAGE, texts, marks, tables }).columns.map((column) => Math.round(column.x));

const title = lines(50, 500, 740, 1, 20);
const twoColumns = [...lines(50, 250, 700, 20), ...lines(300, 500, 700, 20)];
const footer = lines(50, 500, 60, 1);

describe("findPageColumns: the owner's rules (04/12/2026)", () => {
  it("two columns under a title, above a footer: one line in the gutter, over the columns only", () => {
    const { columns } = findPageColumns({
      page: PAGE,
      texts: [...title, ...twoColumns, ...footer],
      marks: [],
      tables: [],
    });
    // Failure value: no column, or a line running into the title or the footer.
    expect(columns).toHaveLength(1);
    expect(columns[0]!.x).toBeGreaterThan(250);
    expect(columns[0]!.x).toBeLessThan(300);
    expect(columns[0]!.top).toBeCloseTo(700 + 7.8, 0);
    expect(columns[0]!.bottom).toBeCloseTo(700 - 19 * 12 - 2.2, 0);
  });

  it("the page's top and bottom are corridors: two columns alone on the page still hold", () => {
    // Failure value: [] (the page edges not counted as corridors, as in the first drawing script).
    expect(xs(twoColumns)).toHaveLength(1);
  });

  it("a white cut by a visible element between two corridors is no column", () => {
    const figure = mark("image", 200, 600, 350, 640);
    // Failure value: one column (the figure straddles the gutter inside the columns' slice).
    expect(xs([...title, ...twoColumns, ...footer], [figure])).toEqual([]);
  });

  it("a white narrower than half an em is no gutter: two runs drawn end to end, line after line (`11-pmogo` p6)", () => {
    // `11-pmogo` p6: « d » ends at 462.29, « ’ » starts at 462.34 (0.05 pt); the widest false white seen is 3.35 pt
    // (`01-use` p69), 0.28 em. Failure value: [300], a line through the words of every line.
    expect(xs([...lines(50, 300, 700, 20), ...lines(300.05, 550, 700, 20)])).toEqual([]);
  });

  it("the seam of two photos side by side stays a gutter: the half em is measured between the texts (Le Centurion p6)", () => {
    // Two full-height photos meeting at x = 300, a panel of text on each, 18 pt: the only white is the seam, 4 pt once
    // each photo loses its 2 pt; the texts stand 80 pt apart. Failure value: [] (the half em, 9 pt, asked of the seam:
    // the two panels read in rows, sentences interleaved).
    const photos = [mark("image", 0, 0, 300, 800), mark("image", 300, 0, 600, 800)];
    expect(xs([...lines(40, 260, 600, 6, 18, 22), ...lines(340, 560, 600, 6, 18, 22)], photos)).toEqual([300]);
  });

  it("a 5 pt gutter beside a 9 pt body stays a gutter (the newspaper `sd-2479793` p1, 0.55 em)", () => {
    // Failure value: [] (the half-em floor set too high for the narrowest real gutter).
    expect(xs([...lines(50, 250, 700, 20, 9, 9.5), ...lines(255, 450, 700, 20, 9, 9.5)])).toEqual([253]);
  });

  it("content on one side only is no column", () => {
    expect(xs([...title, ...lines(50, 250, 700, 20), ...footer])).toEqual([]);
  });

  it("a bulleted list is no column: a side narrower than 40 pt", () => {
    const bullets = lines(50, 55, 700, 10);
    const items = lines(70, 500, 700, 10);
    // Failure value: one column between the bullets and their text.
    expect(xs([...title, ...bullets, ...items, ...footer])).toEqual([]);
  });

  it("a white inside ONE line is a space between words, even with two sizes on that line", () => {
    const words = [...lines(50, 200, 400, 1, 10), ...lines(260, 300, 400, 1, 12), ...lines(360, 550, 400, 1, 10)];
    // Failure value: two columns (the two sizes counted as two lines, the d49 p4 case).
    expect(xs([...title, ...words, ...footer])).toEqual([]);
  });

  it("a column of pictures holds against a column of text: an image is enough on its side", () => {
    const photo = mark("image", 50, 500, 250, 700);
    // Failure value: [] (two lines of text demanded on each side).
    expect(xs([...title, ...lines(300, 500, 700, 20), ...footer], [photo])).toHaveLength(1);
  });

  it("a wide gutter gives ONE line, not one per edge", () => {
    expect(xs([...lines(50, 230, 700, 20), ...lines(320, 500, 700, 20)])).toHaveLength(1);
  });

  it("six columns give five lines", () => {
    const six = [0, 1, 2, 3, 4, 5].flatMap((index) => lines(20 + index * 95, 20 + index * 95 + 75, 700, 15));
    expect(xs(six)).toHaveLength(5);
  });

  it("a table set aside is one opaque block: its inner whites are no columns, its text no content", () => {
    const cells = [...lines(50, 120, 500, 6), ...lines(200, 260, 500, 6), ...lines(350, 420, 500, 6)];
    const table = mark("fill", 45, 420, 430, 510);
    expect(xs([...title, ...cells, ...footer])).not.toEqual([]);
    // Failure value: two columns between the table's cells.
    expect(xs([...title, ...cells, ...footer], [], [table])).toEqual([]);
  });

  it("a thin rule keeps its axis under the 2 pt tolerance and still cuts the gutter", () => {
    const rule = mark("stroke", 40, 600, 520, 600);
    expect(xs([...title, ...twoColumns, ...footer], [rule])).toEqual([]);
  });

  it("non-finite boxes are dropped; past the obstacle cap the page has no column", () => {
    const broken = mark("fill", Number.NaN, 0, 10, 10);
    expect(xs(twoColumns, [broken])).toHaveLength(1);
    const dust = Array.from({ length: MAX_COLUMN_OBSTACLES + 1 }, (_, index) =>
      mark("fill", 0, index * 0.01, 1, index * 0.01 + 0.005),
    );
    // Failure value: one column (the cap not enforced).
    expect(xs(twoColumns, dust)).toEqual([]);
  });
});

describe("findPageColumns: after the code review (04/12/2026)", () => {
  it("a column of pictures at the left of all the text holds, with no wider title above", () => {
    const photo = mark("image", 50, 500, 250, 700);
    // Failure value: [] (the candidate x were bounded by the text alone, from 300).
    expect(xs(lines(300, 500, 700, 20), [photo])).toHaveLength(1);
  });

  it("a hostile page of thousands of rules and dots ends fast, with no column", () => {
    const rules = Array.from({ length: 9000 }, (_, index) =>
      mark("stroke", 0, 100 + index * 0.05, 600, 100 + index * 0.05),
    );
    const dots = Array.from({ length: 9000 }, (_, index) =>
      mark("fill", index * 0.06, 760, index * 0.06 + 0.03, 760.03),
    );
    const result = findPageColumns({ page: PAGE, texts: twoColumns, marks: [...rules, ...dots], tables: [] });
    // Failure value: a `work` count (the page ran to the end: tens of seconds, every interval re-sorting thousands of
    // crossing rules). Asserted on the bound, never on milliseconds a loaded machine would miss.
    expect(result.work).toBeUndefined();
    expect(result.columns).toEqual([]);
  });
});

describe("findPageColumns: a line goes on where one side is blank, if that content holds in one column (04/12/2026)", () => {
  it("a block under the right column, beside the left column's blank, stays in the right column (booklet p13)", () => {
    const left = lines(50, 250, 700, 15);
    const right = lines(300, 500, 700, 15);
    // Under a corridor, a block on the right only: the left column ended above.
    const below = lines(300, 500, 470, 4);
    const { columns } = findPageColumns({
      page: PAGE,
      texts: [...title, ...left, ...right, ...below, ...footer],
      marks: [],
      tables: [],
    });
    expect(columns).toHaveLength(1);
    // Failure value: a bottom near 530 (the line stopped where the left column ended).
    expect(columns[0]!.bottom).toBeLessThan(440);
  });

  it("a title above, over two of four columns, keeps every line under it (festival p4)", () => {
    const four = [0, 1, 2, 3].flatMap((index) => lines(40 + index * 135, 40 + index * 135 + 110, 600, 15));
    // The title crosses the middle line only; the outer lines see it on one side.
    const heading = lines(200, 400, 680, 1, 20);
    const { columns } = findPageColumns({ page: PAGE, texts: [...heading, ...four], marks: [], tables: [] });
    expect(columns).toHaveLength(3);
    // Failure value: the outer lines climbing into the title (tops near 695, the middle one at 607.8).
    expect(columns.every((column) => Math.abs(column.top - columns[0]!.top) < 1)).toBe(true);
  });
});

describe("findPageColumns: a heading alone in its slice never extends a line (welcome booklet p5, 14/12/2026)", () => {
  // A section heading, a column of text beside a picture, the next section's heading, then a paragraph across the page.
  const section = (headingSize: number): ColumnText[] => [
    ...lines(50, 550, 770, 4),
    ...lines(50, 250, 700, 1, headingSize),
    ...lines(50, 280, 660, 12),
    ...lines(50, 250, 480, 1, headingSize),
    ...lines(50, 550, 440, 4),
  ];
  const picture = mark("image", 320, 540, 550, 640);

  it("🔴 the headings above and below the column stay out of it: they head the sections, not the column", () => {
    // FAILS WITH: expected 712.48 to be less than 697 — the line climbed into « Mission, vision et valeurs » and went
    // down into « Objectifs stratégiques », both published in the column's left cell.
    const { columns } = findPageColumns({ page: PAGE, texts: section(16), marks: [picture], tables: [] });
    expect(columns).toHaveLength(1);
    expect(columns[0]!.top).toBeLessThan(697);
    expect(columns[0]!.bottom).toBeGreaterThan(492);
  });

  it("a line of body size alone in its slice still extends the line: the end of the column's own text", () => {
    // Failure value: a top under 697 (every lone line refused, not only a heading).
    const { columns } = findPageColumns({ page: PAGE, texts: section(10), marks: [picture], tables: [] });
    expect(columns).toHaveLength(1);
    expect(columns[0]!.top).toBeGreaterThan(697);
  });
});

describe("findPageColumns: a line ends where content beside it crosses another line's place (festival p7, 04/12/2026)", () => {
  it("a box over the middle line stops the line beside it too, even with a mark in the margin facing it", () => {
    const four = [0, 1, 2, 3].flatMap((index) => lines(40 + index * 135, 40 + index * 135 + 110, 600, 15));
    // A notice box above, over the middle line's place only; a small chevron in the left margin at its height.
    const notice = lines(170, 400, 700, 2);
    const chevron = mark("stroke", 10, 690, 25, 700);
    const { columns } = findPageColumns({ page: PAGE, texts: [...four, ...notice], marks: [chevron], tables: [] });
    expect(columns).toHaveLength(3);
    // Failure value: the left line's top near 707.8 (up to the box), the others at 607.8: two cells instead of four.
    expect(columns.map((column) => Math.round(column.top))).toEqual([608, 608, 608]);
  });
});

describe("findPageColumns: a line is cut, not trimmed, where content crosses another line's place (review, 04/12/2026)", () => {
  it("a two-column section above a four-column one keeps its own line", () => {
    const top = [...lines(50, 290, 740, 8), ...lines(310, 550, 740, 8)];
    const bottom = [50, 190, 310, 440].flatMap((x, index) => lines(x, x + (index % 2 === 1 ? 100 : 110), 600, 15));
    const { columns } = findPageColumns({ page: PAGE, texts: [...top, ...bottom], marks: [], tables: [] });
    // Failure value: three lines, all under the corridor (the top section's line trimmed away).
    expect(columns.filter((column) => column.bottom > 640).map((column) => Math.round(column.x))).toEqual([300]);
    expect(columns.filter((column) => column.top < 620)).toHaveLength(3);
  });
});

describe("findPageColumns: false candidates never cut nor narrow a real line (review, 04/12/2026)", () => {
  it("a bulleted list under the right column keeps the page's column, reaching down over it", () => {
    const left = lines(50, 250, 700, 15);
    const right = lines(300, 500, 700, 15);
    const bullets = lines(300, 305, 470, 4);
    const items = lines(315, 500, 470, 4);
    const { columns } = findPageColumns({
      page: PAGE,
      texts: [...title, ...left, ...right, ...bullets, ...items, ...footer],
      marks: [],
      tables: [],
    });
    // Failure value: [] (the bullets' white, a candidate 35 pt from the real line, made both fail rule 7).
    expect(columns.map((column) => Math.round(column.x))).toEqual([275]);
    expect(columns[0]!.bottom).toBeLessThan(440);
  });
});

describe("findPageColumns: two lines that reach the same place are one (review, 04/12/2026)", () => {
  it("two columns, a block under the right one, two columns again on the same gutter: one line", () => {
    const upper = [...lines(50, 250, 740, 6), ...lines(300, 500, 740, 6)];
    const block = lines(300, 500, 640, 3);
    const lower = [...lines(50, 250, 560, 6), ...lines(300, 500, 560, 6)];
    const { columns } = findPageColumns({ page: PAGE, texts: [...upper, ...block, ...lower], marks: [], tables: [] });
    // Failure value: two identical lines (both candidates reached over the three slices).
    expect(columns).toHaveLength(1);
  });
});

describe("findPageColumns: a column next to a bulleted column (own review, 04/12/2026)", () => {
  it("the line stays in the real gutter, not in the white between the bullets and their text", () => {
    const prose = lines(50, 250, 700, 15);
    const bullets = lines(300, 305, 700, 15);
    const items = lines(315, 500, 700, 15);
    const { columns } = findPageColumns({
      page: PAGE,
      texts: [...title, ...prose, ...bullets, ...items, ...footer],
      marks: [],
      tables: [],
    });
    // Failure value: [310] (the real line at 275 went first, by increasing x, leaving the bullets' white).
    expect(columns.map((column) => Math.round(column.x))).toEqual([275]);
  });
});

describe("findPageColumns: a rule drawn in pieces stays whole (04/12/2026, annual report doc 17)", () => {
  it("two abutting pieces of one rule still cut the gutter at their joint", () => {
    // A financial table ruled in pieces, one per column: 50-275 then 275-500, the joint right in the gutter.
    const pieces = [mark("fill", 50, 600, 275, 600.4), mark("fill", 275, 600, 500, 600.4)];
    // Failure value: one column through the joint (the 2 pt tolerance trimmed both ends, opening a 4 pt hole).
    expect(xs([...title, ...twoColumns, ...footer], pieces)).toEqual([]);
  });
});

describe("findPageColumns: a table region over most of the page is not set aside (04/12/2026, sd-4979761)", () => {
  it("crop marks read as a page-wide grid do not erase the page's columns", () => {
    const pageWide = mark("fill", -20, 17, 1204, 759);
    // Failure value: [] (everything inside the « table » set aside, the two columns with it).
    expect(xs([...title, ...twoColumns, ...footer], [], [pageWide])).toHaveLength(1);
  });
});

describe("findPageColumns: the bounds come before the work they bound (security review, 08/12/2026)", () => {
  it("tables times boxes past the work bound: the page has no column, and no mark was read", () => {
    let reads = 0;
    const counted = (index: number): ColumnMark => ({
      kind: "fill",
      get xMin() {
        reads += 1;
        return index * 0.005;
      },
      xMax: index * 0.005 + 0.002,
      yMin: 10,
      yMax: 10.002,
    });
    const marks = Array.from({ length: 100_000 }, (_, index) => counted(index));
    const tables = Array.from({ length: 300 }, (_, index) => mark("fill", 10, 100 + index * 2, 60, 101 + index * 2));
    const result = findPageColumns({ page: PAGE, texts: twoColumns, marks, tables });
    expect(result.columns).toEqual([]);
    // Failure value: 30 400 000 (every mark tested against every table before any bound was looked at).
    expect(reads).toBe(0);
  });

  it("welding the rules never searches the whole list for each mark", () => {
    const rules = Array.from({ length: 50 }, (_, index) => mark("stroke", 40, 100 + index * 5, 45, 100 + index * 5));
    const searches = vi.spyOn(Array.prototype, "includes");
    try {
      findPageColumns({ page: PAGE, texts: twoColumns, marks: rules, tables: [] });
      // Failure value: 50 (a search of the thin marks for each mark: quadratic on a page of 100 000 rules).
      expect(searches).toHaveBeenCalledTimes(0);
    } finally {
      searches.mockRestore();
    }
  });
});
