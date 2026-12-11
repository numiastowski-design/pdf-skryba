/** The form a table without rules takes (`./pdf-row-forms.ts`): pairs read as paragraphs, rows of blocks and texts side
 *  by side as layouts (owner's decision of 09/12/2026). Synthetic boxes only. */
import { describe, expect, it } from "vitest";

import { zoneReading, type FormPicture, type FormText, type FormZone } from "./pdf-row-forms";

const text = (y: number, x0: number, x1: number, size = 11): FormText => ({ y, x0, x1, size });

// Two paragraphs side by side, a picture in the left column (the page of the app's scenario « no paragraph is cut by
// the picture »): Helvetica 11, baselines 16 pt apart, the reading by coordinates splits the first line from the rest.
const SIDE_BY_SIDE: FormZone = {
  texts: [
    text(740, 60, 214),
    text(724, 60, 268),
    text(560, 60, 264),
    text(544, 60, 185),
    text(740, 330, 450),
    text(724, 330, 611),
    text(708, 330, 470),
    text(590, 330, 415),
    text(574, 330, 442),
  ],
  pictures: [{ x0: 60, x1: 250, top: 690, bottom: 610 }],
  cuts: [296.8],
  rowEdges: [748.58, 735.08, 541.58],
  lone: [],
};

// Years beside their titles (a CV): one title on two lines, every row on the line spacing.
const YEARS = [413, 400, 386, 373, 346].map((y) => text(y, 70, 99, 9));
const TITLES = [
  [413, 112],
  [400, 123],
  [386, 207],
  [373, 311],
  [359, 231],
  [346, 293],
].map(([y, width]) => text(y!, 142, 142 + width!, 9));
const CV_EDGES = [420, 406.5, 393, 379.5, 352.5, 343];

// Two paragraphs side by side of like line lengths (no pairs), over something else.
const AROUND = [text(740, 60, 260), text(724, 60, 270), text(740, 330, 535), text(724, 330, 520), text(708, 330, 530)];
const RIGHT_UNDER = [text(650, 330, 530), text(634, 330, 520)];

describe("zoneReading: pairs, rows of blocks, or layouts", () => {
  it("years beside their titles, every row on the line spacing: pairs, read as paragraphs", () => {
    // Failure value: « layouts » (a CV cut into side-by-side sections, the year away from its title).
    expect(
      zoneReading({ texts: [...YEARS, ...TITLES], pictures: [], cuts: [125.5], rowEdges: CV_EDGES, lone: [] }),
    ).toEqual({ form: "paragraphs" });
  });

  it("the same CV, each line in two pieces (a bold title, then the rest; « 2015 », then « – 2018 »): still pairs", () => {
    const halves = (piece: FormText): FormText[] => {
      const middle = (piece.x0 + piece.x1) / 2;
      return [
        { ...piece, x1: middle - 1 },
        { ...piece, x0: middle + 1 },
      ];
    };
    const texts = [...YEARS, ...TITLES].flatMap(halves);
    // Failure value: « layouts » (each half counted as a line: every row holding two lines on both sides).
    expect(zoneReading({ texts, pictures: [], cuts: [125.5], rowEdges: CV_EDGES, lone: [] })).toEqual({
      form: "paragraphs",
    });
  });

  it("a short label beside a long value, both on two lines, rows a paragraph white apart: one layout per row", () => {
    const labels = [700, 690.5, 660, 650.5].map((y) => text(y, 72, 112, 9));
    const values = [700, 690.5, 660, 650.5].map((y) => text(y, 150, 450, 9));
    // Failure value: « paragraphs » (the two lines of each side read one after the other, label and value mixed).
    expect(
      zoneReading({ texts: [...labels, ...values], pictures: [], cuts: [130], rowEdges: [710, 675, 645], lone: [] }),
    ).toEqual({ form: "layouts" });
  });

  it("two paragraphs side by side and a picture: three layouts, the picture beside the end of the right paragraph", () => {
    // Failure value: the table's own rows (a split at 735.08, inside both paragraphs).
    expect(zoneReading(SIDE_BY_SIDE)).toEqual({ form: "layouts", edges: [748.58, 697.79, 570.08, 541.58] });
  });

  it("a picture behind the whole zone (a background) cuts nothing", () => {
    const background: FormPicture = { x0: 0, x1: 612, top: 760, bottom: 530 };
    // Failure value: [748.58, 541.58] (one layout over the whole zone).
    expect(zoneReading({ ...SIDE_BY_SIDE, pictures: [...SIDE_BY_SIDE.pictures, background] })).toEqual({
      form: "layouts",
      edges: [748.58, 697.79, 570.08, 541.58],
    });
  });

  it("a line over the cut under two paragraphs closes their section: the right paragraph under it joins nothing", () => {
    const zone: FormZone = {
      texts: [...AROUND, text(680, 60, 500), ...RIGHT_UNDER],
      pictures: [],
      cuts: [296.8],
      rowEdges: [748.58, 735.08, 600],
      lone: [],
    };
    // Failure value: [748.58, 697.08, 600] (the line in one column only, joined to a paragraph under it in the other):
    // a paragraph on the right under it, then one on the left.
    expect(zoneReading(zone)).toEqual({ form: "layouts", edges: [748.58, 697.08, 668.08, 600] });
    const leftUnder = [text(650, 60, 260), text(634, 60, 255)];
    expect(zoneReading({ ...zone, texts: [...AROUND, text(680, 60, 500), ...leftUnder] })).toEqual({
      form: "layouts",
      edges: [748.58, 697.08, 668.08, 600],
    });
  });

  it("a lone row (a title between two tables) closes its section, even in one column", () => {
    const zone: FormZone = {
      texts: [...AROUND, text(680, 60, 250), ...RIGHT_UNDER],
      pictures: [],
      cuts: [296.8],
      rowEdges: [748.58, 735.08, 690, 670, 600],
      lone: [2],
    };
    // Failure value: [748.58, 697.08, 600] (the title in the left column joined to the right paragraph under it).
    expect(zoneReading(zone)).toEqual({ form: "layouts", edges: [748.58, 697.08, 668.08, 600] });
  });

  it("a picture over the cut closes its section like a line over it", () => {
    const zone: FormZone = {
      texts: [...AROUND, text(650, 60, 260), text(634, 60, 255)],
      pictures: [{ x0: 200, x1: 400, top: 688, bottom: 670 }],
      cuts: [296.8],
      rowEdges: [748.58, 735.08, 600],
      lone: [],
    };
    // Failure value: [748.58, 696.79, 600] (the picture in the right column, joined to the left paragraph under it).
    expect(zoneReading(zone)).toEqual({ form: "layouts", edges: [748.58, 696.79, 664.29, 600] });
  });

  it("more than two columns: no form, the zone stays a table (owner's decision of 09/12/2026)", () => {
    const rows = [560, 544, 528].flatMap((y) => [text(y, 60, 210), text(y, 380, 396), text(y, 430, 454)]);
    // Failure value: a form (« paragraphs » or « layouts »): an invoice's figures away from their columns.
    expect(zoneReading({ texts: rows, pictures: [], cuts: [300, 420], rowEdges: [570, 536, 520], lone: [] })).toBe(
      undefined,
    );
  });

  it("two columns, one without a line: no form, the zone stays a table", () => {
    const texts = [text(560, 60, 210), text(544, 60, 200)];
    // Failure value: « paragraphs » (a symmetry of no lines read as a pair).
    expect(zoneReading({ texts, pictures: [], cuts: [300], rowEdges: [570, 552, 535], lone: [] })).toBe(undefined);
  });
});
