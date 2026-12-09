/** The form a table without rules takes (`./pdf-row-forms.ts`): pairs read as paragraphs, rows of blocks and texts side
 *  by side as layouts (owner's decision of 09/12/2026). Synthetic boxes only. */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { formedRow, zoneReading, type FormLine } from "./pdf-row-forms";

const line = (column: number, row: number, y: number, x0: number, x1: number, size = 11): FormLine => ({
  column,
  row,
  y,
  x0,
  x1,
  size,
});

// Two paragraphs side by side, a picture in the left column (the page of the app's scenario « no paragraph is cut by
// the picture »): Helvetica 11, baselines 16 pt apart, the reading by coordinates splits the first line from the rest.
const SIDE_BY_SIDE = {
  lines: [
    line(0, 0, 740, 60, 214),
    line(0, 1, 724, 60, 268),
    line(0, 1, 560, 60, 264),
    line(0, 1, 544, 60, 185),
    line(1, 0, 740, 330, 450),
    line(1, 1, 724, 330, 611),
    line(1, 1, 708, 330, 470),
    line(1, 1, 590, 330, 415),
    line(1, 1, 574, 330, 442),
  ],
  rows: 2,
  pictures: [{ column: 0, top: 690, bottom: 610 }],
  top: 748.58,
  bottom: 541.58,
};

describe("zoneReading: pairs, rows of blocks, or layouts", () => {
  it("years beside their titles, every row on the line spacing: pairs, read as paragraphs", () => {
    const years = [413, 400, 386, 373, 346].map((y, row) => line(0, row, y, 70, 99, 9));
    const titles = [
      [413, 112, 0],
      [400, 123, 1],
      [386, 207, 2],
      [373, 311, 3],
      [359, 231, 3],
      [346, 293, 4],
    ].map(([y, width, row]) => line(1, row!, y!, 142, 142 + width!, 9));
    // Failure value: « layouts » (a CV cut into side-by-side sections, the year away from its title).
    expect(
      zoneReading({ lines: [...years, ...titles], rows: 5, pictures: [], top: 420, bottom: 343 }, "joined"),
    ).toEqual({ form: "paragraphs" });
  });

  it("a short label beside a long value, both on two lines, rows a paragraph white apart: one layout per row", () => {
    const labels = [700, 690.5, 660, 650.5].map((y, index) => line(0, index >> 1, y, 72, 112, 9));
    const values = [700, 690.5, 660, 650.5].map((y, index) => line(1, index >> 1, y, 150, 450, 9));
    // Failure value: « paragraphs » (the two lines of each side read one after the other, label and value mixed).
    expect(
      zoneReading({ lines: [...labels, ...values], rows: 2, pictures: [], top: 710, bottom: 645 }, "joined"),
    ).toEqual({ form: "layouts" });
  });

  it("two paragraphs side by side, one variant: one layout over the whole zone", () => {
    expect(zoneReading(SIDE_BY_SIDE, "one")).toEqual({ form: "layouts", edges: [748.58, 541.58] });
  });

  it("two paragraphs side by side, joined variant: three layouts, the picture beside the end of the right paragraph", () => {
    // Failure value: the table's own rows (a split at 735.08, inside both paragraphs).
    expect(zoneReading(SIDE_BY_SIDE, "joined")).toEqual({ form: "layouts", edges: [748.58, 697.79, 570.08, 541.58] });
  });

  it("two paragraphs side by side, picture-alone variant: the picture is a layout of its own", () => {
    expect(zoneReading(SIDE_BY_SIDE, "pictureAlone")).toEqual({
      form: "layouts",
      edges: [748.58, 697.79, 604.29, 541.58],
    });
  });
});

const paragraph = (text: string): IRBlock => ({ kind: "paragraph", inlines: [{ text }] });

describe("formedRow: a rendered row in the form of its zone", () => {
  const table = {
    kind: "table" as const,
    rows: [{ cells: [{ blocks: [paragraph("2017")] }, { blocks: [paragraph("Director"), paragraph("North")] }] }],
  };

  it("paragraphs: the cells' blocks in reading order, left then right", () => {
    expect(formedRow([table], "paragraphs", table)).toEqual([
      paragraph("2017"),
      paragraph("Director"),
      paragraph("North"),
    ]);
  });

  it("layouts: one section per row, a column per cell", () => {
    expect(formedRow([table], "layouts", table)).toEqual([
      { kind: "columns", cells: [[paragraph("2017")], [paragraph("Director"), paragraph("North")]] },
    ]);
  });

  it("a row that is no table (a picture alone) stays as it is", () => {
    const picture = { kind: "image" } as unknown as IRBlock;
    expect(formedRow([picture], "layouts", undefined)).toEqual([picture]);
  });
});
