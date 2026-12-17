/** Every specimen of every case family, replayed on its real page: the family must still publish what it was born for.
 *  Reads PDFs with our reader. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";

type TableBlock = Extract<IRBlock, { kind: "table" }>;
import { walkBlocks } from "doc-ir/internal";
import { extractPdf } from "../../extractor/pdf";
import { ALIGNED_GRID_FAMILIES, CASE_FAMILIES } from "./index";
import { RULES_CUT_AT_CELLS } from "./rules-cut-at-cells";
import { CELL_SHADING_STROKE } from "./cell-shading-stroke";
import { THIN_EMPTY_ROWS } from "./thin-empty-rows";
import { FOOT_ROW_PAST_FRAME } from "./foot-row-past-frame";
import { ROWS_LOWER_THAN_TEXT } from "./rows-lower-than-text";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

const cellText = (table: TableBlock, row: number, col: number): string => {
  const texts: string[] = [];
  walkBlocks(table.rows[row]?.cells[col]?.blocks ?? [], (block) => {
    if (block.kind === "paragraph" || block.kind === "heading")
      texts.push(block.inlines.map((inline) => inline.text).join(""));
  });
  return texts.join(" ").replace(/\s+/gu, " ").trim();
};

const tablesOf = (blocks: readonly IRBlock[]): TableBlock[] => {
  const tables: TableBlock[] = [];
  walkBlocks(blocks, (block) => {
    if (block.kind === "table") tables.push(block);
  });
  return tables;
};

describe("case families: each specimen still publishes what its family decides", () => {
  it("🔴 the families hold the fill-in form born on 06-homes page 6 (13/12/2026)", () => {
    // FAILS WITH: [] — no family yet.
    expect(CASE_FAMILIES.flatMap((family) => family.specimens.map((specimen) => specimen.file))).toContain(
      "docx-reel/06-homes-england-ims-registration-Word.pdf",
    );
  });

  it("🔴 the families hold the ruled list born on 07-gba page 16 (16/12/2026)", () => {
    // FAILS WITH (16/12/2026): expected [ Array(1) ] to include 'docx-heading-reel/07-gba-plus-analysi…' — the page was
    // published flat by the one-column rule.
    expect(CASE_FAMILIES.flatMap((family) => family.specimens.map((specimen) => specimen.file))).toContain(
      "docx-heading-reel/07-gba-plus-analysis-report-virtual-assistant-Word.pdf",
    );
  });

  it("🔴 the families hold the continued table born on 07-moj page 13 (17/12/2026)", () => {
    // FAILS WITH (17/12/2026): expected [ …(6) ] to include 'docx-reel/07-moj-data-sharing-guidance-Word.pdf' — the page
    // was published flat by the one-column rule, its empty label column dropped.
    expect(CASE_FAMILIES.flatMap((family) => family.specimens.map((specimen) => specimen.file))).toContain(
      "docx-reel/07-moj-data-sharing-guidance-Word.pdf",
    );
  });

  for (const family of CASE_FAMILIES) {
    for (const specimen of family.specimens) {
      it(`${family.name}: ${specimen.file} page ${specimen.page} publishes a ${specimen.firstColumn.length} × ${specimen.columns} table`, async () => {
        const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
        const firstColumns = tablesOf(pages[specimen.page - 1] ?? []).map((table) => ({
          table,
          column: table.rows.map((_, row) => cellText(table, row, 0)),
        }));
        const found = firstColumns.find(({ column }) => column.join("|") === specimen.firstColumn.join("|"));
        expect(
          found,
          `tables of the page, first columns: ${JSON.stringify(firstColumns.map(({ column }) => column))}`,
        ).toBeDefined();
        // The grid's width in every row: a merged row (a banner across the form) counts the columns it spans.
        // FAILS WITH (16/12/2026, 06-homes p5): expected [ 2 ] to strictly equal [ 4 ] — « Organisation Name |
        // Organisation Code », its two blanks dropped: the family did not apply.
        expect(
          found!.table.rows.map((row) => row.cells.reduce((width, cell) => width + (cell.colspan ?? 1), 0)),
        ).toStrictEqual(specimen.firstColumn.map(() => specimen.columns));
        // A row holding a blank to fill is no header: the first label of a form is not a column title.
        // FAILS WITH (16/12/2026, 06-homes p6 and p5): expected [ +0 ] to strictly equal [] — the first row was a header;
        // p8: expected [ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, …(2) ] to strictly equal [] — every row was.
        expect(
          found!.table.rows.flatMap((row, index) =>
            row.cells.some((cell) => cell.blocks.length === 0) && row.cells.some((cell) => cell.header === true)
              ? [index]
              : [],
          ),
        ).toStrictEqual([]);
        // A drawn box around a block of text is a framed one-cell table (17/12/2026), no form: no blank column to keep.
        // FAILS WITH (17/12/2026, 38-SOP p3): AssertionError: expected undefined to be true — the box was published flat.
        if (family.decision === "framed") {
          expect(found!.table.framed).toBe(true);
          return;
        }
        // FAILS WITH (13/12/2026): undefined — the blank answer column was dropped by the app's renderer (doc-ir
        // `withoutEmptyTableParts`) until the family marked its table.
        expect(found!.table.keepsBlankColumns).toBe(true);
      });
    }
  }
});

describe("rules cut at the cells: each specimen publishes its table, its header row on top", () => {
  for (const specimen of RULES_CUT_AT_CELLS.specimens)
    it(`${specimen.file} page ${specimen.page} publishes a ${specimen.firstColumn.length} × ${specimen.columns} table`, async () => {
      // FAILS WITH (17/12/2026), dgf p2: « expected undefined to be defined » — six paragraphs, no table.
      const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
      const tables = tablesOf(pages[specimen.page - 1] ?? []);
      const found = tables.find(
        (table) => table.rows.map((_, row) => cellText(table, row, 0)).join("|") === specimen.firstColumn.join("|"),
      );
      expect(found).toBeDefined();
      expect(found!.rows.map((row) => row.cells.length)).toStrictEqual(
        specimen.firstColumn.map(() => specimen.columns),
      );
      expect(found!.rows[0]!.cells.every((cell) => cell.header === true)).toBe(true);
    }, 120_000);
});

/** The specimens of the families that change a grid's geometry only: each page publishes its table, every row as wide
 *  as the grid, no row added or invented. */
const geometrySpecimens = [
  ...CELL_SHADING_STROKE.specimens.map((specimen) => ({ family: CELL_SHADING_STROKE.name, specimen })),
  ...THIN_EMPTY_ROWS.specimens.map((specimen) => ({ family: THIN_EMPTY_ROWS.name, specimen })),
  ...ROWS_LOWER_THAN_TEXT.specimens.map((specimen) => ({ family: ROWS_LOWER_THAN_TEXT.name, specimen })),
  ...FOOT_ROW_PAST_FRAME.specimens.map((specimen) => ({ family: FOOT_ROW_PAST_FRAME.name, specimen })),
];

describe("families of the grid's geometry: each specimen publishes its table, every row as wide as the grid", () => {
  // FAILS WITH (17/12/2026), thin empty rows: « first columns: [["Facture type","","Part de la collectivité",…]]:
  // expected undefined to be defined » (49 p12, an invented empty row before each section); [["Respondent","2017/18",
  // "Correctional Service Canada",""]] (55 p12); [["# Anglophone","","# Francophone",""]] (07-gba p9).
  // Rows lower than their text, 55 p16: « first columns: []: expected undefined to be defined » — the grey table refused.
  // Last row past the frame, 55 p28: « first columns: [["19(1)(d)","19(1)(e)","19(1)(f)","20","21"],…]: expected
  // undefined to be defined » — « 22.4 | 0 » left out of the table.
  for (const { family, specimen } of geometrySpecimens)
    it(`${family}: ${specimen.file} page ${specimen.page} publishes a ${specimen.firstColumn.length} × ${specimen.columns} table`, async () => {
      // FAILS WITH (17/12/2026, main before fix/simple-tables), 47 p10 and p32: « first columns: []: expected undefined
      // to be defined » — the false columns at the centre lines of the shading strokes had the table refused.
      const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
      const tables = tablesOf(pages[specimen.page - 1] ?? []);
      const found = tables.find(
        (table) => table.rows.map((_, row) => cellText(table, row, 0)).join("|") === specimen.firstColumn.join("|"),
      );
      expect(
        found,
        `first columns: ${JSON.stringify(tables.map((t) => t.rows.map((_, r) => cellText(t, r, 0))))}`,
      ).toBeDefined();
      expect(found!.rows.map((row) => row.cells.reduce((sum, cell) => sum + (cell.colspan ?? 1), 0))).toStrictEqual(
        specimen.firstColumn.map(() => specimen.columns),
      );
    }, 120_000);
});

describe("borderless grid families: each specimen's page publishes no table, and its list", () => {
  for (const family of ALIGNED_GRID_FAMILIES)
    for (const specimen of family.specimens)
      it(`${family.name}: ${specimen.file} page ${specimen.page} publishes a list of ${specimen.items} items`, async () => {
        const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, specimen.file))));
        const blocks = pages[specimen.page - 1] ?? [];
        // FAILS WITH (15/12/2026, 04-nserc p10): a 5 × 2 table, « → » alone in every first cell.
        expect(tablesOf(blocks).length).toBe(0);
        const lists = blocks.filter((block) => block.kind === "list");
        expect(lists.map((list) => list.items.length)).toContain(specimen.items);
      }, 120_000);
});

describe("ruled list: the one-column grids it leaves flat", () => {
  // Chart gridlines, ruled but no row closed (06 p38); a framed text section of many lines per row (10-lpc p32). Until
  // 16/12/2026 the framed section was 48-Programme p5: its « Savoirs | Savoir-faire » rows are two columns since
  // (`../refine/partial-separators.ts`), so the page has no one-column grid left. Since 17/12/2026 the foot of the
  // 10-lpc p32 frame is a form of its own (`../refine/ruled-fields.ts`): the page's tables hold none of the section.
  const flatPages = [
    {
      file: "docx-heading-reel/06-sshrcs-performance-in-2023-24_report-on-competitions-final-e-Word.pdf",
      page: 38,
      section: "",
    },
    { file: "docx-reel/10-lpc-invitation-to-tender-Word.pdf", page: 32, section: "We confirm that" },
  ];
  for (const { file, page, section } of flatPages)
    it(`${file} page ${page} publishes its section in no table but a framed box`, async () => {
      const { pages } = await extractPdf(new Uint8Array(readFileSync(join(fixtures, file))));
      const tables = tablesOf(pages[page - 1] ?? []);
      if (section === "") expect(tables.length).toBe(0);
      else {
        const holding = tables.filter((table) =>
          table.rows.some((row, index) => row.cells.some((_, col) => cellText(table, index, col).includes(section))),
        );
        // Since 17/12/2026 a section the page draws ONE box around is a framed one-cell table (`./outlined-block.ts`),
        // never a ruled list: 10-lpc p32 is boxed from the previous page down to the form.
        expect(holding.filter((table) => table.framed !== true)).toStrictEqual([]);
      }
    }, 120_000);
});
