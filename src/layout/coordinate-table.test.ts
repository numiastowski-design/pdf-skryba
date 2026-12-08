/** A table read by the coordinates of its text (`./coordinate-table.ts`), on hand-made boxes. Each case states its
 *  failure value. */
import { describe, expect, it } from "vitest";

import { coordinateTable } from "./coordinate-table";
import type { ColumnText } from "./page-columns";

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
