/** A table read by the coordinates of its text (`./coordinate-table.ts`), on hand-made boxes. Each case states its
 *  failure value. */
import { describe, expect, it } from "vitest";

import { coordinateTable } from "./coordinate-table";
import type { ColumnText } from "../../columns";

const SIZE = 9;
const text = (x: number, baseline: number, width: number): ColumnText => ({
  xMin: x,
  xMax: x + width,
  yMin: baseline - 0.22 * SIZE,
  yMax: baseline + 0.78 * SIZE,
  baseline,
  fontSize: SIZE,
});
/** A row of an invoice: a label, a quantity, a unit price, a total ending at x = 527. */
const item = (baseline: number, label: number, total: number) => [
  text(60, baseline, label),
  text(380, baseline, 16),
  text(430, baseline, 24),
  text(527 - total, baseline, total),
];

describe("coordinateTable: the columns stand where no text passes, a row opens with text in two columns", () => {
  it("four lines of a label and three figures: four columns, four rows", () => {
    const boxes = [item(560, 80, 44), item(544, 170, 34), item(528, 150, 34), item(512, 120, 28)].flat();
    const table = coordinateTable(boxes)!;
    // Failure value: undefined, or one cut (the figures stacked in one column).
    expect(table.cuts).toHaveLength(3);
    expect(table.cuts[0]).toBeGreaterThan(230);
    expect(table.cuts[0]).toBeLessThan(380);
    expect(table.cuts[2]).toBeGreaterThan(454);
    expect(table.cuts[2]).toBeLessThan(483);
    expect(table.splits).toHaveLength(3);
    expect(table.splits[0]).toBeLessThan(560);
    expect(table.splits[0]).toBeGreaterThan(544);
  });

  it("a title alone on its line above the rows stays out of the table", () => {
    const boxes = [text(60, 600, 130), ...item(560, 80, 44), ...item(544, 170, 34)];
    const table = coordinateTable(boxes)!;
    // Failure value: a top above the title (the title read as a cell of the first row).
    expect(table.top).toBeLessThan(600);
    expect(table.top).toBeGreaterThan(560);
    expect(table.splits).toHaveLength(1);
  });

  it("cells over two and three lines, the rows further apart than the lines: a line white opens no row", () => {
    // The first risk runs over two lines, as its answer does: a line white with text in both columns under it.
    const risks = [700, 689, 660, 620].map((baseline) => text(60, baseline, 150));
    const answers = [700, 689, 678, 660, 649, 638, 620, 609].map((baseline) => text(280, baseline, 240));
    const table = coordinateTable([...risks, ...answers])!;
    // Failure value: three splits (the first risk's second line a row of its own), or none.
    expect(table.cuts).toHaveLength(1);
    expect(table.splits).toHaveLength(2);
    expect(table.splits[0]).toBeLessThan(678);
    expect(table.splits[0]).toBeGreaterThan(660);
  });

  it("a label beside the last line of its paragraph: the row opens at the paragraph white above it", () => {
    // A CV: « Responsabilités » beside the first of three lines; « Résultats » a little below the last of four,
    // 18 pt of white between the paragraphs, 2.5 pt between their lines.
    const values = [700, 688.5, 677, 650, 638.5, 627, 615.5].map((baseline) => text(195, baseline, 300));
    const labels = [text(72, 700, 70), text(72, 612, 40)];
    const table = coordinateTable([...labels, ...values])!;
    // Failure value: a split under 627, the paragraph's last line in the row of « Résultats », its first three in
    // the row above (« …le déploiement de | l'agilité… »).
    expect(table.splits).toHaveLength(1);
    expect(table.splits[0]).toBeGreaterThan(657);
    expect(table.splits[0]).toBeLessThan(675);
  });

  it("two addresses side by side, their baselines half a point apart: line whites of 0.5 and 1.1 pt raise no row", () => {
    const line = (x: number, baseline: number, width: number): ColumnText => ({
      xMin: x,
      xMax: x + width,
      yMin: baseline - 2.2,
      yMax: baseline + 7.8,
      baseline,
      fontSize: 10,
    });
    const sender = [618.1, 596, 585, 574].map((baseline) => line(57, baseline, 90));
    const recipient = [617.6, 606.5, 595.5, 584.5, 573.4].map((baseline) => line(312, baseline, 200));
    const table = coordinateTable([...sender, ...recipient])!;
    // Failure value: the second row raised above « DIRECTION REGIONALE HAUTS-DE-FRANCE » (606.5), the recipient's
    // second line taken from the first row.
    expect(table.splits[0]).toBeLessThan(605);
  });

  it("one line in six that runs over a white (a caption) does not close it", () => {
    const rows = [560, 544, 528, 512, 496].flatMap((baseline) => item(baseline, 120, 34));
    const caption = text(60, 576, 420);
    const table = coordinateTable([caption, ...rows])!;
    // Failure value: two cuts, the label and the quantity in one column.
    expect(table.cuts).toHaveLength(3);
  });

  it("a white that only a space between two words shows (under 0.9 font size) is no separator", () => {
    // A CV's labels beside their values; one value is two pieces of text 6 pt apart (0.67 em), the only line that
    // reaches right of x = 245: the stretch beyond is crossed by that line alone, and read as a gutter.
    const lines = [700, 688, 676, 664, 652, 640].flatMap((baseline) => [
      text(60, baseline, 60),
      text(195, baseline, 50),
    ]);
    const words = [text(195, 628, 71), text(272, 628, 228), text(60, 628, 40)];
    const table = coordinateTable([...lines, ...words])!;
    // Failure value: two cuts, « Modernisation des | technologies web… » cut in two cells.
    expect(table.cuts).toHaveLength(1);
    expect(table.cuts[0]).toBeGreaterThan(120);
    expect(table.cuts[0]).toBeLessThan(195);
  });

  it("two neighbouring columns never filled in one row, one over the other: one column", () => {
    const rows = [560, 544, 528, 512, 496, 480, 464, 448].flatMap((baseline) => [
      text(60, baseline, 100),
      text(300, baseline, 40),
    ]);
    // Two headers a little to the right of the figures they stand over, on lines of their own beside a label.
    const headers = [592, 576].flatMap((baseline) => [text(60, baseline, 60), text(336, baseline, 30)]);
    const table = coordinateTable([...headers, ...rows])!;
    // Failure value: two cuts, the headers in a column of their own beside an empty cell.
    expect(table.cuts).toHaveLength(1);
  });

  it("a row that would open on two lines of one column: no table (text on its own line spacing beside another)", () => {
    const side = [700, 688, 676, 664].map((baseline) => text(52, baseline, 60));
    const prose = [700, 690.5, 681, 671.5, 662].map((baseline) => text(208, baseline, 300));
    // Failure value: a table whose rows cut both texts into pieces.
    expect(coordinateTable([...side, ...prose])).toBeUndefined();
  });

  it("two lists side by side, each on its own lines: no table (the lines of one do not stand on the other's)", () => {
    // One grid of 24 baselines: the right list on every third one, the left on the others and on two of those.
    const grid = Array.from({ length: 24 }, (_, index) => index);
    const left = grid
      .filter((index) => index % 3 !== 0 || index === 6 || index === 15)
      .map((index) => text(60, 700 - index * 11, 200));
    const right = grid.filter((index) => index % 3 === 0).map((index) => text(320, 700 - index * 11, 200));
    // Failure value: a table (a catalogue's two columns of lots cut into rows at the few lines that meet by chance; the
    // axis labels of a chart beside its bars).
    expect(coordinateTable([...left, ...right])).toBeUndefined();
  });

  it("one column: no table", () => {
    expect(coordinateTable([700, 689, 678].map((baseline) => text(60, baseline, 300)))).toBeUndefined();
  });
});

describe("coordinateTable: a line alone in the first column after a paragraph white opens a row (08/12/2026)", () => {
  // Report 55 p26's geometry: labels and figures, a section title alone, a caption alone, a column header alone in the
  // second column, then labels and figures again; line whites 3 pt, the whites around the title 12 pt and more.
  const row = (baseline: number) => [text(40, baseline, 150), text(320, baseline, 20)];
  const boxes = [
    ...row(700),
    ...row(688),
    ...row(676),
    text(40, 650, 120),
    text(40, 626, 140),
    text(300, 602, 60),
    ...row(590),
    ...row(578),
    ...row(566),
  ];

  it("the title and the caption are rows of their own, marked lone; the header joins the row under it (rule 3 bis)", () => {
    const table = coordinateTable(boxes)!;
    // Failure value: five splits and no lone row (« Section 2 » in the cell of the « Total » above, report 55 p26).
    expect(table.splits).toHaveLength(7);
    expect(table.lone).toEqual([3, 4]);
  });

  it("a second paragraph of a value cell (second column alone after a paragraph white) stays in its row", () => {
    const cell = [...row(700), ...row(688), text(320, 662, 150), text(320, 650, 150), ...row(624), ...row(612)];
    // Failure value: a lone row, or a row more (a cell cut at its paragraph white). The two kinds of whites (rule 3)
    // keep the four first lines in one row.
    const table = coordinateTable(cell)!;
    expect(table.lone).toBeUndefined();
    expect(table.splits).toHaveLength(1);
  });
});

describe("coordinateTable: in a table with rules, a line of figures opens a row, the lines around it go by their neighbours (09/12/2026)", () => {
  /** A piece of text with what it says. */
  const said = (x: number, baseline: number, width: number, words: string) => ({
    ...text(x, baseline, width),
    text: words,
  });
  /** A figure ending at `right`, about 5 pt a character. */
  const figure = (right: number, baseline: number, words: string) =>
    said(right - 5 * words.length, baseline, 5 * words.length, words);
  /** A line of a label at `x` and three figures ending at x = 278, 328 and 377. */
  const figures = (baseline: number, label: string | undefined, values: [string, string, string]) => [
    ...(label === undefined ? [] : [said(70.3, baseline, 5 * label.length, label)]),
    figure(278, baseline, values[0]),
    figure(328, baseline, values[1]),
    figure(377, baseline, values[2]),
  ];

  it("a figures statement between its rules: one row a line of figures, a wrapped label and a two-line header stay whole", () => {
    const boxes = [
      // A header of two lines, each cell ending where its figures end.
      said(260.9, 682.18, 20, "Loans"),
      said(311.1, 682.18, 20, "Loans"),
      said(228.9, 671.86, 52, "commercial"),
      said(290, 671.86, 41, "sovereign"),
      said(359.4, 671.86, 20.6, "Total"),
      // A group label alone, the lines of its group indented under it.
      said(56, 659.98, 22, "Loans"),
      ...figures(648.58, "Small", ["8 508", "-", "8 508"]),
      ...figures(637.06, "Medium", ["11", "422", "433"]),
      ...figures(625.54, "Large", ["425", "16 992", "17 417"]),
      ...figures(613.54, undefined, ["8 944", "17 414", "26 358"]),
      // A group label wrapped on two lines, a line white above it.
      said(56, 590.02, 135.2, "Financing commitments and"),
      said(56, 578.5, 70.2, "contingent items"),
      ...figures(566.98, "Commitments", ["941", "2 273", "3 214"]),
      ...figures(555.58, "Guarantees", ["-", "18 500", "18 500"]),
      ...figures(543.58, undefined, ["941", "20 773", "21 714"]),
      said(56, 531.55, 21, "Total"),
      figure(272.9, 531.55, "9 885"),
      said(272.9, 531.55, 5, "$"),
      figure(323.1, 531.55, "38 187"),
      said(323.1, 531.55, 5, "$"),
      figure(371.9, 531.55, "48 072"),
      said(371.9, 531.55, 5, "$"),
    ];
    const table = coordinateTable(boxes, [669.6, 623.1, 611.1, 553.2, 541.2, 529.1])!;
    // Failure value (before 09/12/2026): 8 splits, the label « Loans » in the row of the header and the wrapped label in the
    // row of its group's first line of figures.
    expect(table.splits).toHaveLength(10);
    expect(table.lone).toBeUndefined();
    // Read by its rules: a table the PDF draws, published as a table (09/12/2026). Failure value: undefined.
    expect(table.ruled).toBe(true);
    // No row between the two lines of the header, nor between the two lines of the wrapped label.
    expect(table.splits.some((split) => split < 682.18 && split > 671.86)).toBe(false);
    expect(table.splits.some((split) => split < 590.02 && split > 578.5)).toBe(false);
    // The group label alone is a row of its own, over the first line of its group.
    expect(table.splits.some((split) => split < 659.98 && split > 648.58)).toBe(true);
  });

  it("a title between two tables of figures, in a stretch between rules with no figures, stays out (report 55 p26)", () => {
    const row = (baseline: number, label: string, value: string) => [
      said(36.2, baseline, 5 * label.length, label),
      figure(421.2, baseline, value),
    ];
    const boxes = [
      ...row(360, "Received", "5,981"),
      ...row(349, "Closed", "6,065"),
      ...row(338, "Carried over", "24,544"),
      said(30.8, 301.49, 140, "Section 2: Informal requests"),
      said(30.8, 277.25, 128.5, "2.1 Number of informal requests"),
      said(365.8, 253.73, 88, "Number of Requests"),
      ...row(242.81, "Received", "408"),
      ...row(232.01, "Outstanding", "156"),
      ...row(221.09, "Closed", "381"),
    ];
    const table = coordinateTable(boxes, [356.7, 345.8, 334.9, 321.85, 251.45, 240.65, 229.85, 219])!;
    // Failure value (before 09/12/2026): lone [3, 4], the title and its caption apart, and the header of the second table
    // in the row of its first figures (one cell « Number of Requests » over « 408 »).
    expect(table.lone).toEqual([3]);
    expect(table.splits).toHaveLength(7);
    expect(table.splits.some((split) => split < 253.73 && split > 242.81)).toBe(true);
  });

  it("a label wrapped where its next word would have run into the next column joins the line under it, set a little to the right (09/12/2026)", () => {
    /** A line of a label and three figures ending at x = 237, 297 and 357. */
    const line = (baseline: number, x: number, width: number, label: string, values: [string, string, string]) => [
      said(x, baseline, width, label),
      figure(237, baseline, values[0]),
      figure(297, baseline, values[1]),
      figure(357, baseline, values[2]),
    ];
    const boxes = [
      said(193.9, 165.86, 43.4, "2023-2024"),
      said(253.9, 165.86, 43.4, "2022-2023"),
      said(313.9, 165.86, 43.4, "2021-2022"),
      ...line(153.86, 56, 26.6, "Alpha", ["90", "77", "56"]),
      // The first line of a label, to x = 170.2: the first word of the line under it, 35.8 pt, would end at 206, past
      // the next column's text (193.9). That line starts 5 pt to the right.
      said(56, 142.34, 114.2, "Other items carried to the"),
      ...line(130.82, 61, 76.7, "general account", ["1", "1", "1"]),
      // A group label, to x = 78.2: the first word under it, 22 pt, would end at 100.2. Its lines start 14.3 pt right.
      said(56, 119.3, 22.2, "Loans"),
      ...line(107.78, 70.3, 22, "Small", ["8", "7", "5"]),
      ...line(96.26, 70.3, 22, "Large", ["4", "3", "2"]),
      ...line(84.26, 56, 21.1, "Total", ["91", "78", "57"]),
    ];
    const table = coordinateTable(boxes, [163.5, 94, 82])!;
    // Failure value: 7 splits, one between the two lines of the wrapped label (report 17 p15: its first line a row
    // alone, facing empty cells).
    expect(table.splits).toHaveLength(6);
    expect(table.splits.some((split) => split < 142.34 && split > 130.82)).toBe(false);
    // The group label is still a row of its own.
    expect(table.splits.some((split) => split < 119.3 && split > 107.78)).toBe(true);
  });

  /** `05-canada` p10, « Statement of Revenue and Expenses », in its own 9.96 pt type: « Revenue » at 316.13, the first
   *  line of its group 9.96 pt under it (`under`), the next lines 12 pt apart. */
  const revenue = (under: number) => {
    const at = (x: number, baseline: number, width: number, words: string) => ({
      xMin: x,
      xMax: x + width,
      yMin: baseline - 0.22 * 9.96,
      yMax: baseline + 0.78 * 9.96,
      baseline,
      fontSize: 9.96,
      text: words,
    });
    const line = (baseline: number, label: string, values: [string, string]) => [
      at(61, baseline, 5 * label.length, label),
      at(383 - 5 * values[0].length, baseline, 5 * values[0].length, values[0]),
      at(425 - 5 * values[1].length, baseline, 5 * values[1].length, values[1]),
    ];
    return [
      at(362, 342.17, 18, "Mar"),
      at(405, 342.17, 18, "Mar"),
      at(55, 330.17, 130, "(in millions of Canadian dollars)"),
      at(361, 330.17, 20, "2024"),
      at(403, 330.17, 20, "2023"),
      at(55, 316.13, 36, "Revenue"),
      ...line(316.13 - under, "Loan interest and guarantee fees", ["831", "823"]),
      ...line(304.17 - under, "CEBA loan interest", ["47", "-"]),
      ...line(292.17 - under, "Total Revenue", ["3,513", "915"]),
      at(55, 280.17 - under, 40, "Expenses"),
      ...line(268.17 - under, "CEBA transfer payment expense", ["-", "441"]),
    ];
  };
  const revenueRules = [327, 297.7, 285.7];

  it("a line whose box only TOUCHES the box of the line under it is a band of its own (`05-canada` p10, 16/12/2026)", () => {
    // Baselines 9.96 pt apart in 9.96 pt type: « Revenue »'s floor and the next line's top are both 313.9388.
    const table = coordinateTable(revenue(9.96), revenueRules);
    // FAILS WITH (16/12/2026): undefined — the two touching lines made one band of two lines in the first column, and
    // the statement was refused (rules 4 and 7).
    expect(table?.ruled).toBe(true);
    // « Revenue » is a row of its own, over the first line of its group.
    expect(table?.splits.some((split) => split < 316.13 && split > 306.17)).toBe(true);
  });

  it("two lines whose boxes really overlap are still one band: the statement is refused, as before", () => {
    // Failure value: a table. A chart's labels overlap by 0.89 to 13.5 pt (`06-sshrcs` p79): one band, no table.
    expect(coordinateTable(revenue(8.96), revenueRules)).toBeUndefined();
  });
});

describe("coordinateTable: bounded against a hostile page (review 10/12/2026)", () => {
  it("past MAX_SEPARATORS column gaps, reads no table", async () => {
    const { MAX_SEPARATORS } = await import("./coordinate-table");
    // Twenty rows of 70 figures, 30 pt apart: a grid too wide to be a table.
    const texts = Array.from({ length: 20 * 70 }, (_, i) => text((i % 70) * 30, 700 - Math.floor(i / 70) * 14, 12));
    expect(MAX_SEPARATORS).toBeLessThan(69);
    // Failure value: a table of 70 columns.
    expect(coordinateTable(texts)).toBeUndefined();
  });
});
