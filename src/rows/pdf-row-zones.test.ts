/** The rows of a column zone (`./pdf-row-zones.ts`) on hand-made pages: a zone that is a table is cut into one zone
 *  per row; an article's gutter and a sidebar are not; the tables of a zone's rows are one table. */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import type { PdfSourcePage } from "../extractor/pdf-source";
import type { PdfTextRun } from "../extractor/pdf-source";
import { mergeRowTables, rowPlaceOf, tableZones } from "./pdf-row-zones";

const run = (x: number, y: number, width: number) => ({ text: "text", x, y, width, fontSize: 9, isRotated: false });
const pageOf = (runs: ReturnType<typeof run>[]): PdfSourcePage => ({ runs }) as unknown as PdfSourcePage;

const years = [413, 400, 386, 373, 346].map((y) => run(70, y, 29));
const titles = [
  [413, 112],
  [400, 123],
  [386, 207],
  [373, 311],
  [359, 231],
  [346, 293],
].map(([y, width]) => run(142, y!, width!));
const CV = pageOf([...years, ...titles]);
const CV_LINE = { x: 125.5, top: 420.8, bottom: 343.7 };

const rowsOf = (page: PdfSourcePage, zone: { top: number; bottom: number; cuts: number[] }) => tableZones([zone], page);

describe("tableZones: a zone that is a table becomes one zone per row", () => {
  it("years beside their titles, one title on two lines: five rows, the second line stays in its row", () => {
    const zones = rowsOf(CV, { ...CV_LINE, cuts: [CV_LINE.x] });
    // Failure value: one zone (the years read as one column: « 2018 2017 2015 2001 »), or six (the title's second
    // line in a row of its own, facing an empty cell).
    expect(zones).toHaveLength(5);
    expect(zones[0]!.top).toBe(420.8);
    expect(zones[4]!.bottom).toBe(343.7);
    expect(zones.every((zone, index) => index === 0 || zone.top === zones[index - 1]!.bottom)).toBe(true);
    expect(zones.slice(1).every((zone, index) => zone.top < years[index]!.y && zone.top > years[index + 1]!.y)).toBe(
      true,
    );
    // The fourth row holds both lines of the fourth title.
    expect(zones[4]!.top).toBeLessThan(359);
    expect(new Set(zones.map((zone) => zone.rows)).size).toBe(1);
    expect(zones[0]!.rows).toBeDefined();
    // No rule: pairs, published as paragraphs (09/12/2026). Failure value: undefined (a table).
    expect(zones.every((zone) => zone.form === "paragraphs")).toBe(true);
  });

  it("two paragraphs side by side and a picture, no rule: three layouts, the picture beside the end of the right one", () => {
    const said = (x: number, y: number, width: number) => ({
      text: "words",
      x,
      y,
      width,
      fontSize: 11,
      isRotated: false,
    });
    const page = pageOf([
      said(60, 740, 154),
      said(60, 724, 208),
      said(60, 560, 204),
      said(60, 544, 125),
      said(330, 740, 120),
      said(330, 724, 281),
      said(330, 708, 140),
      said(330, 590, 85),
      said(330, 574, 112),
    ]);
    const picture = { kind: "image" as const, xMin: 60, xMax: 250, yMin: 610, yMax: 690 };
    const zones = tableZones([{ top: 748.58, bottom: 541.58, cuts: [296.8] }], page, [picture]);
    // Failure value: two zones split at 735.08, inside both paragraphs (a table whose first row is one line of each).
    expect(zones.map((zone) => [zone.top, zone.bottom])).toEqual([
      [748.58, 697.79],
      [697.79, 570.08],
      [570.08, 541.58],
    ]);
    expect(zones.every((zone) => zone.form === "layouts")).toBe(true);
  });

  it("two columns of prose on one baseline grid: an article, the zone as it is", () => {
    const prose = [0, 1, 2, 3, 4, 5].flatMap((row) => [run(52, 700 - row * 9.5, 136), run(208, 700 - row * 9.5, 104)]);
    const zone = { top: 720, bottom: 640, cuts: [200] };
    // Failure value: six zones (each line faces one), and the article is read across its gutter.
    expect(rowsOf(pageOf(prose), zone)).toEqual([zone]);
  });

  it("four narrow columns of prose side by side, the zone cut at its last gutter only: the zone as it is", () => {
    // A report's criteria (four columns of about 9 font sizes, each a sentence on four to six lines): the left of the
    // zone's one cut holds three columns, the right one column too short to pass for prose on its own.
    const widths = [86, 88, 81, 85, 83, 87];
    const lengths = [5, 6, 4, 6];
    const prose = [70, 178, 286, 395].flatMap((x, column) =>
      widths.slice(0, lengths[column]).map((width, line) => run(x, 560 - line * 15.5, width)),
    );
    const zone = { top: 578, bottom: 470, cuts: [383] };
    // Failure value: six zones, one per line, every sentence cut at each line.
    expect(rowsOf(pageOf(prose), zone)).toEqual([zone]);
  });

  it("a zone whose one cut only a space between two words shows, and no table: no zone, its lines read whole", () => {
    // A booklet's address: « …Move on Digital services | et B&B », 0.83 font size apart, the only line across the cut.
    const lines = [run(47, 603, 271), run(325.5, 603, 42), run(47, 588, 135), run(47, 573, 202), run(47, 558, 172)];
    const zone = { top: 612, bottom: 545, cuts: [323.9] };
    // Failure value: the zone as it is, « et B&B » in a column of its own.
    expect(rowsOf(pageOf(lines), zone)).toEqual([]);
  });

  it("a date beside a paragraph, twice: two rows, the paragraph whole in its row", () => {
    const dates = [700, 660].map((y) => run(72, y, 40));
    const paragraphs = [700, 690.5, 681, 660, 650.5].map((y) => run(150, y, 300));
    const zones = rowsOf(pageOf([...dates, ...paragraphs]), { top: 710, bottom: 645, cuts: [130] });
    expect(zones).toHaveLength(2);
    expect(zones[1]!.top).toBeLessThan(681);
    expect(zones[1]!.top).toBeGreaterThan(660);
  });

  it("cells that both run over two lines, a third line alone: the line white opens no row", () => {
    const labels = [700, 690.5, 660, 650.5, 620, 610.5].map((y) => run(72, y, 50));
    const values = [700, 690.5, 681, 660, 650.5, 620, 610.5].map((y, index) =>
      run(150, y, index % 2 === 0 ? 300 : 120),
    );
    const zones = rowsOf(pageOf([...labels, ...values]), { top: 710, bottom: 605, cuts: [140] });
    // Failure value: six zones, each cell cut in two (the borderless table 17: « ...de depot et la » / « table de tri »).
    expect(zones).toHaveLength(3);
    expect(zones[1]!.top).toBeLessThan(681);
    expect(zones[1]!.top).toBeGreaterThan(660);
  });

  it("a sidebar of short lines beside prose on another line spacing: no row starts on one line a column, no rows", () => {
    const sidebar = [700, 688, 676, 664].map((y) => run(52, y, 60));
    const prose = [700, 690.5, 681, 671.5, 662].map((y) => run(208, y, 300));
    const zone = { top: 710, bottom: 655, cuts: [200] };
    // Failure value: several zones, and the sidebar is cut into pieces beside pieces of the prose.
    expect(rowsOf(pageOf([...sidebar, ...prose]), zone)).toEqual([zone]);
  });

  it("a label and three figures a line, the zone's cuts missing one: the table's own separators, a zone per row", () => {
    const rows = [560, 544, 528].flatMap((y) => [run(60, y, 150), run(380, y, 16), run(430, y, 24), run(495, y, 32)]);
    const zones = rowsOf(pageOf(rows), { top: 570, bottom: 520, cuts: [300, 420] });
    // Failure value: the zone as it was (two cuts, no rows): the figures stacked by column, away from their labels.
    expect(zones).toHaveLength(3);
    expect(zones[0]!.cuts).toHaveLength(3);
  });

  it("two columns of numbered lots on one line grid, their lots starting at other heights: no table across them", () => {
    // The catalogue p7's geometry: a number, then lines of varied widths 11.3 pt apart, a blank line between lots;
    // left lots of 5, 4 and 6 lines, right lots of 3, 6 and 5, all on one grid.
    const widths = [191, 22, 68, 122, 206, 150];
    const column = (numberX: number, textX: number, lots: number[]) => {
      const runs: ReturnType<typeof run>[] = [];
      let line = 0;
      for (const length of lots) {
        runs.push({ ...run(numberX, 704.6 - 11.3 * line, 11), fontSize: 10 });
        for (let index = 0; index < length; index += 1)
          runs.push({ ...run(textX, 704.6 - 11.3 * (line + index), widths[index]!), fontSize: 10 });
        line += length + 1;
      }
      return runs;
    };
    const page = pageOf([...column(30, 65, [5, 4, 6]), ...column(296, 331, [3, 6, 5])]);
    const zone = { top: 715, bottom: 500, cuts: [290] };
    // Failure value: one zone per row of a table across the two columns (the catalogue p7: lots 94 to 96 in one row).
    expect(rowsOf(page, zone)).toEqual([zone]);
  });

  it("a rule across the whole zone with one line under it closes the table: that line is no row (08/12/2026)", () => {
    // A CV's geometry: labels at x 71, texts at x 192, the job's bottom border at y 330 in three segments (Word cuts a
    // border at each cell edge), the next job's title line under it, still inside the zone.
    const rows = [470, 440, 400, 344].flatMap((y) => [run(71, y, 50), run(192, y, 300)]);
    const next = [run(70.9, 304.3, 90), run(513.8, 304.3, 23.5)];
    const rule = [67.1, 187.6, 188.1].map((x, index) => ({
      kind: "fill" as const,
      xMin: x,
      xMax: [188.3, 188.1, 542.8][index]!,
      yMin: 329.9,
      yMax: 330.4,
    }));
    const zones = tableZones([{ top: 480, bottom: 302, cuts: [160] }], pageOf([...rows, ...next]), rule);
    // Failure value: a zone holding y 304.3 (« SOCIETE GENERALE | 2015 », a row of the table above it).
    expect(zones.some((zone) => zone.bottom < 304.3)).toBe(false);
    expect(zones.at(-1)!.bottom).toBeCloseTo(330.15, 1);
  });

  it("a rule right over a total line closes nothing: the total is the table's last row", () => {
    // A financial table's geometry: the total's rule 2.3 pt over the total's letters, the total alone under it.
    const rows = [490, 477, 464.2].flatMap((y) => [run(56, y, 40), run(250, y, 20), run(450, y, 20)]);
    const total = [run(56, 451.5, 20), run(250, 451.5, 20), run(450, 451.5, 20)];
    const rule = [{ kind: "fill" as const, xMin: 54, xMax: 560, yMin: 461.6, yMax: 462.1 }];
    const zones = tableZones([{ top: 500, bottom: 445, cuts: [200] }], pageOf([...rows, ...total]), rule);
    // Failure value: a last zone ending at y 461.85 (« Total » out of its table, report 05 p7).
    expect(zones.at(-1)!.bottom).toBe(445);
  });

  it("a rule under a header with the table's body under it closes nothing", () => {
    const rows = [470, 440, 400, 344].flatMap((y) => [run(71, y, 50), run(192, y, 300)]);
    const rule = [{ kind: "stroke" as const, xMin: 67, xMax: 543, yMin: 460, yMax: 460.5 }];
    const zones = tableZones([{ top: 480, bottom: 330, cuts: [160] }], pageOf(rows), rule);
    // Failure value: a last zone ending at y 460 (the body read as plain lines).
    expect(zones.at(-1)!.bottom).toBe(330);
  });

  it("a header bar 2.4 pt thick, drawn in pieces, is a rule: the header is no part of the first row (16/12/2026)", () => {
    // `05-canada` p10, « Statement of Receivables »: the bar under the header, 2.4 pt high, in pieces cut at the cell
    // edges, some 2.4 pt long; a 0.48 pt rule over the total.
    const said = (x: number, y: number, width: number, text: string) => ({
      text,
      x,
      y,
      width,
      fontSize: 10,
      isRotated: false,
    });
    const runs = [
      said(55, 661.6, 20, "as at"),
      said(362, 661.6, 18, "Mar"),
      said(405, 661.6, 18, "Mar"),
      said(55, 649.6, 130, "(in millions of Canadian dollars)"),
      said(320, 649.6, 24, "Notes"),
      said(360, 649.6, 20, "2024"),
      said(402, 649.6, 20, "2023"),
      ...(
        [
          [635.74, "CEBA loans receivable", "3", "8,508", "40,153"],
          [625.66, "CEBA allowance for transfer payments", "3", "-", "(12,870)"],
          [613.66, "CEBA accrued interest", "", "47", "-"],
          [601.66, "Net CEBA receivable", "", "8,555", "27,283"],
        ] as const
      ).flatMap(([y, label, note, mar24, mar23]) => [
        said(55, y, 5 * label.length, label),
        ...(note === "" ? [] : [said(336, y, 5, note)]),
        said(383 - 5 * mar24.length, y, 5 * mar24.length, mar24),
        said(425 - 5 * mar23.length, y, 5 * mar23.length, mar23),
      ]),
    ];
    const piece = (xMin: number, xMax: number, yMin: number, yMax: number) => ({
      kind: "fill" as const,
      xMin,
      xMax,
      yMin,
      yMax,
    });
    const bar = [54, 308.3, 310.7, 342.1, 344.5, 381.1, 383.5, 425.3].flatMap((x, index, edges) =>
      index + 1 < edges.length ? [piece(x, edges[index + 1]!, 645.1, 647.5)] : [],
    );
    const zones = tableZones([{ top: 677, bottom: 595, cuts: [281] }], pageOf(runs), [
      ...bar,
      piece(54, 425.4, 611.02, 611.5),
    ]);
    // FAILS WITH (16/12/2026): no zone opens under the bar — the header was one row with « CEBA loans receivable ».
    expect(zones.some((zone) => zone.top < 647.4 && zone.top > 643.5)).toBe(true);
  });

  it("a bullet list (a bullet alone 1.2 em left of each item) is no table: the bullets are no column", () => {
    // Report 23 p3's geometry: 11 pt items at x 148.8, their bullets at 130.8, a heading over them.
    const said = (text: string, x: number, y: number, width: number) => ({ ...run(x, y, width), text, fontSize: 11 });
    const items = [299.4, 285.5, 271.5, 257.4].flatMap((y) => [
      said("•", 130.8, y, 5.1),
      said("75-79 ans", 148.8, y, 44),
    ]);
    const zones = rowsOf(pageOf([said("Population", 112.8, 313.5, 175), ...items]), {
      top: 311,
      bottom: 255,
      cuts: [294],
    });
    // Failure value: four zones cut at x 142 (« • | 75-79 ans », a table of bullets).
    expect(zones).toEqual([{ top: 311, bottom: 255, cuts: [294] }]);
  });

  it("a title alone between two tables leaves the table: no zone for it, and the rows under it are another table", () => {
    const row = (y: number) => [run(40, y, 150), run(320, y, 20)];
    const page = pageOf([...row(700), ...row(688), ...row(676), run(40, 650, 120), ...row(624), ...row(612)]);
    const zones = rowsOf(page, { top: 710, bottom: 600, cuts: [250] });
    // Failure value: the title inside a zone of the first group (« Section 2 » in the cell of the « Total » above it).
    expect(zones.some((zone) => zone.top > 650 && zone.bottom < 650)).toBe(false);
    expect(new Set(zones.map((zone) => zone.rows)).size).toBe(2);
  });

  it("a contents list (titles, then page numbers that never go down) is left to its own reader", () => {
    const numbered = (text: string, x: number, y: number, width: number) => ({ ...run(x, y, width), text });
    const entries = [3, 5, 8, 12].flatMap((page, index) => [
      numbered("Chapter", 60, 700 - index * 14, 120 + index * 20),
      numbered("title", 200 + index * 20, 700 - index * 14, 40),
      numbered(String(page), 520, 700 - index * 14, 10),
    ]);
    const zone = { top: 710, bottom: 650, cuts: [500] };
    // Failure value: four zones on the table's own separators (a contents list whose titles stand in two aligned
    // parts came out in three columns: « ARTICLE 1 », « OBJET DU PRÊT », « P.4 »).
    expect(tableZones([zone], pageOf(entries))).toEqual([zone]);
  });

  it("a zone that holds zones, its text a table: the table's rows (a short gutter inside a figures table)", () => {
    const holding = [
      { top: 420.8, bottom: 343.7, cuts: [125.5], inner: [undefined, [{ top: 400, bottom: 350, cuts: [300] }]] },
    ];
    // Failure value: the zone as it was, the years in one cell and the titles in another (an annual report's note:
    // the labels in one cell, the figures of six columns run together in the next).
    expect(tableZones(holding, CV)).toHaveLength(5);
  });

  it("a zone that holds zones, its text no table, is left as it is", () => {
    const prose = [0, 1, 2, 3, 4, 5].flatMap((row) => [run(52, 700 - row * 9.5, 136), run(208, 700 - row * 9.5, 104)]);
    const holding = [
      { top: 720, bottom: 640, cuts: [200], inner: [undefined, [{ top: 700, bottom: 660, cuts: [260] }]] },
    ];
    expect(tableZones(holding, pageOf(prose))).toEqual(holding);
  });
});

describe("mergeRowTables: the rows of one zone are one table", () => {
  const cell = (text: string) => ({ blocks: [{ kind: "paragraph", inlines: [{ text }] }] as IRBlock[] });
  const table = (...texts: string[]): IRBlock => ({ kind: "table", rows: [{ cells: texts.map(cell) }] });

  const place = (group: number, columns = [0, 1], width = 2) => ({ group, width, columns });

  it("a row with no text in a column of its zone keeps an empty cell there, and joins the others", () => {
    const merged = mergeRowTables(
      [[table("Label", "1", "2")], [table("3", "4")]],
      [place(0, [0, 1, 2], 3), place(0, [1, 2], 3)],
    );
    // Failure value: two tables, the second of two cells (the figures of a total's row under the wrong columns).
    expect(merged).toHaveLength(1);
    const rows = (merged[0] as { rows: { cells: { blocks: unknown[] }[] }[] }).rows;
    expect(rows[1]!.cells).toHaveLength(3);
    expect(rows[1]!.cells[0]!.blocks).toEqual([]);
  });

  it("a group of pairs: each row's cells read as paragraphs, left then right (09/12/2026)", () => {
    const pairs = { ...place(0), form: "paragraphs" as const };
    const merged = mergeRowTables([[table("2018", "a")], [table("2017", "b")]], [pairs, pairs]);
    // Failure value: one table of two rows.
    expect(merged.map((block) => block.kind)).toEqual(["paragraph", "paragraph", "paragraph", "paragraph"]);
  });

  it("a group of layouts: one layout per row, the text of one column only beside an empty column (09/12/2026)", () => {
    const layouts = { ...place(0), form: "layouts" as const };
    const alone = { ...layouts, columns: [0] };
    const merged = mergeRowTables(
      [[table("left", "right")], [{ kind: "paragraph", inlines: [{ text: "below" }] }]],
      [layouts, alone],
    );
    // Failure value: one table of two rows.
    expect(merged.map((block) => block.kind)).toEqual(["columns", "columns"]);
    expect((merged[1] as { cells: unknown[][] }).cells[1]).toEqual([]);
  });

  it("a group with a form lets no table out: a title over a row's table stays, the table takes the form", () => {
    const pairs = { ...place(0), form: "paragraphs" as const };
    const title = { kind: "heading", level: 3, inlines: [{ text: "Experience" }] } as IRBlock;
    const merged = mergeRowTables([[title, table("2018", "a")], [table("2017", "b")]], [pairs, pairs]);
    // Failure value: heading, table, paragraph, paragraph (the first row not one plain table, kept as it was).
    expect(merged.map((block) => block.kind)).toEqual(["heading", "paragraph", "paragraph", "paragraph", "paragraph"]);
  });

  it("three one-row tables of one group: one table of three rows", () => {
    const merged = mergeRowTables(
      [[table("2018", "a")], [table("2017", "b")], [table("2015", "c")]],
      [place(0), place(0), place(0)],
    );
    // Failure value: three tables.
    expect(merged).toHaveLength(1);
    expect((merged[0] as { rows: unknown[] }).rows).toHaveLength(3);
  });

  it("a row already rendered as a table of several rows joins too (numbered items, the catalogue p7)", () => {
    const items = (...rows: string[][]): IRBlock => ({
      kind: "table",
      rows: rows.map((r) => ({ cells: r.map(cell) })),
    });
    const merged = mergeRowTables([[items(["94", "a"], ["95", "b"])], [items(["96", "c"])]], [place(0), place(0)]);
    // Failure value: two tables, the items' table cut where the zone's rows were cut.
    expect(merged).toHaveLength(1);
    expect((merged[0] as { rows: unknown[] }).rows).toHaveLength(3);
  });

  it("the joined table keeps its own marks, each column as wide as its widest part", () => {
    const sized = (widths: number[], ...texts: string[]): IRBlock => ({
      kind: "table",
      columnWidths: widths,
      rows: [{ cells: texts.map(cell) }],
    });
    const merged = mergeRowTables([[sized([20, 206], "94", "a")], [sized([22, 214], "96", "c")]], [place(0), place(0)]);
    // Failure value: [20, 206], the widths of the first part alone (the catalogue p7: 206.3 for 214.3).
    expect((merged[0] as { columnWidths: number[] }).columnWidths).toEqual([22, 214]);
  });

  it("a row with text in its first column only, inside its group's table, is a row of it (09/12/2026)", () => {
    const label = { kind: "paragraph", inlines: [{ text: "Loans" }] } as IRBlock;
    const merged = mergeRowTables(
      [[table("Year", "2024", "2023")], [label], [table("Small", "8 508", "40 153")]],
      [place(0, [0, 1, 2], 3), place(0, [0], 3), place(0, [0, 1, 2], 3)],
    );
    // Failure value: table, paragraph, table (report 17 p8: « Prêts » and « Engagements de financement et passifs
    // éventuels » cut the statement in three tables).
    expect(merged).toHaveLength(1);
    const rows = (merged[0] as { rows: { cells: { blocks: unknown[] }[] }[] }).rows;
    expect(rows).toHaveLength(3);
    expect(rows[1]!.cells.map((cell) => cell.blocks)).toEqual([[label], [], []]);
  });

  it("a row with text in another column only, right over its group's table, is the first row of it (09/12/2026)", () => {
    const header = { kind: "paragraph", inlines: [{ text: "Number" }] } as IRBlock;
    const merged = mergeRowTables(
      [[header], [table("Received", "408")], [table("Closed", "381")]],
      [place(0, [1]), place(0), place(0)],
    );
    // Failure value: paragraph, table (report 55 p26: the header of a value column, over an empty first cell, came out
    // as a paragraph above its table).
    expect(merged).toHaveLength(1);
    const rows = (merged[0] as { rows: { cells: { blocks: unknown[] }[] }[] }).rows;
    expect(rows).toHaveLength(3);
    expect(rows[0]!.cells.map((cell) => cell.blocks)).toEqual([[], [header]]);
  });

  it("a row with text in one column only and no table of its group next to it stays as it is", () => {
    const alone = { kind: "paragraph", inlines: [{ text: "Number" }] } as IRBlock;
    const merged = mergeRowTables(
      [[alone], [table("a", "b")], [alone], [alone]],
      [place(0, [1]), place(1), place(2, [1]), place(2, [0])],
    );
    // Failure value: a table of one row and an empty cell for a line that faces nothing.
    expect(merged.map((block) => block.kind)).toEqual(["paragraph", "table", "paragraph", "paragraph"]);
  });

  it("another group, no group, or a row that is not one plain table starts again", () => {
    const heading = { kind: "heading", level: 1, inlines: [{ text: "t" }] } as IRBlock;
    const merged = mergeRowTables(
      [[table("a", "b")], [table("c", "d")], [table("e", "f")], [heading, table("g", "h")], [table("i", "j", "k")]],
      [place(0), place(1), undefined, place(1), place(1)],
    );
    expect(merged.map((block) => block.kind)).toEqual(["table", "table", "table", "heading", "table", "table"]);
  });
});

describe("rowPlaceOf: where a row of bands stands in its zone of rows", () => {
  const zones = [{ top: 470, bottom: 440, cuts: [200], rows: 0 }];
  const band = (x: number, width: number) => [[[run(x, 450, width) as unknown as PdfTextRun]]];

  it("a row of one band inside the second column stands there: a header over its column", () => {
    expect(rowPlaceOf(zones, band(365.8, 88.1))).toEqual({ group: 0, width: 2, columns: [1] });
  });

  it("a row of one band that runs over a cut, most of it in the second column, stands in no column (09/12/2026)", () => {
    // Failure value: columns [1] (report 17 p8: the title of a second table, x 54 to 436 over a cut, became a cell
    // of the table above it once a row in one column could join a table).
    expect(rowPlaceOf(zones, band(54, 382))).toEqual({ group: 0, width: 2, columns: [-1] });
  });

  it("a row of one band that starts in the first column stands there, over a cut or not", () => {
    expect(rowPlaceOf(zones, band(56, 250))?.columns).toEqual([0]);
  });

  it("in a zone with a form, a row of one band over the cut stands in no column: it comes out as it is", () => {
    const layouts = [{ ...zones[0]!, form: "layouts" as const }];
    // Failure value: columns [0] (a line across the page in the left half of a layout).
    expect(rowPlaceOf(layouts, band(56, 250))?.columns).toEqual([-1]);
  });

  it("a row of layouts that opens on a picture's band (no text) takes its place from its first band of text (09/12/2026)", () => {
    const layouts = [{ ...zones[0]!, form: "layouts" as const }];
    const picture = [[]] as unknown as PdfTextRun[][];
    // Failure value: undefined (the picture beside the end of a paragraph published as a table).
    expect(rowPlaceOf(layouts, [picture, ...band(365.8, 88.1)])).toEqual({
      group: 0,
      width: 2,
      columns: [-1, 1],
      form: "layouts",
    });
  });
});

describe("tableZones: bounded against a hostile page (review 10/12/2026)", () => {
  it("reads 30 000 runs on one line of a zone in well under a second", () => {
    const line = Array.from({ length: 30_000 }, (_, i) => run(200 + i * 0.01, 400, 5));
    const started = performance.now();
    tableZones([{ top: 420, bottom: 380, cuts: [150] }], pageOf(line));
    // Failure value: each run copies its line again, 450 million copies.
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("reads 200 000 runs of a zone without passing one argument per run", () => {
    const runs = Array.from({ length: 200_000 }, (_, i) => run(10 + (i % 300), 380 + (i % 40), 5));
    // Failure value: a RangeError from a spread of 200 000 arguments.
    expect(() => tableZones([{ top: 420, bottom: 380, cuts: [150] }], pageOf(runs))).not.toThrow();
  });
});
