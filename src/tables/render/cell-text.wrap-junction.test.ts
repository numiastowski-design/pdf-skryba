/**
 * Wrap junction of `recomposeCellText` (chantier tableaux PDF, tranche « repeintures invisibles », sous-règle JONCTION, 27/10/2026).
 * Measured on 32 Word/PDF pairs (2 464 junctions):
 *  - J1 « cut token »: the upper VISUAL line holds ONE token (no blank), ends with a letter or digit, and the lower line starts with a
 *    lowercase LETTER (a digit start keeps its space — no measured case wants the glue, and « 13,834 » + « 56 » would invent a
 *    number): the junction has NO space (11/12 true cases fixed, 0/2298 false positive).
 *  - J2 « hyphen »: the upper line ends with ASCII « - » or « _ »: no space, the hyphen stays (25/25, 0 false positive).
 *    The em dash « — » stays OUT of the rule (written limit).
 * Every case asserts ONE output line: a case that does not join at all would test nothing.
 */
import { describe, expect, it } from "vitest";

import { recomposeCellText, type CellBounds } from "./cell-text";
import type { Fragment } from "../../layout";

const WIDE: CellBounds = { left: 200, right: 560 }; // 360 pt

const g = (text: string, x: number, y: number, width: number): Fragment => ({ text, x, y, width, height: 8 });

/** A visual line whose width is `fill` of the cell, one glyph per character, starting at the left margin. */
const filled = (text: string, y: number, fill: number): Fragment[] => {
  const width = ((WIDE.right - WIDE.left) * fill) / text.length;
  return [...text].map((ch, i) => g(ch, WIDE.left + 1 + i * width, y, width));
};

/** Upper line fills 96 % (it OPENS a wrap), lower line fills ~8 % (the asymmetry that arms `pendingWrap`). */
const wrapped = (upper: string, lower: string): string[] =>
  recomposeCellText([...filled(upper, 700, 0.96), ...filled(lower, 690, 0.08)], WIDE).map((l) => l.text);

describe("recomposeCellText — wrap junction, rule J1 (cut token)", () => {
  it("J1 (11 true cases of 12): one long token cut by the cell, lower line starts lowercase: joined WITHOUT space", () => {
    // FAILS WITH (today): expected [ '…/{toStopAreaId}/schedu les' ] to deeply equal [ '…/{toStopAreaId}/schedules' ] (a space is written).
    const upper = "/lines/{lineId}/stopAreas/{stopAreaId}/to/{toStopAreaId}/schedu";
    expect(wrapped(upper, "les")).toEqual([`${upper}les`]);
  });

  it("guard: a lower line starting with a DIGIT keeps its space — no measured case wants the glue, and gluing could invent a number (review of 27/10/2026, « 13,834 » + « 56 »)", () => {
    const upper = "/v3/networks/{networkId}/lines/{lineId}/stopPoints/{stopPointId}/to/{toStopPointId}/sched";
    expect(wrapped(upper, "2ules")).toEqual([`${upper} 2ules`]);
  });

  it("guard: J2 keeps a space the document wrote after the hyphen (a trailing blank glyph on the upper line)", () => {
    expect(wrapped("une plage de valeurs 10 - ", "20")).toEqual(["une plage de valeurs 10 - 20"]);
  });

  it("guard (« INFORMATION » / « FLOW », doc 13): one token, lower line starts UPPERCASE: space kept", () => {
    expect(wrapped("INFORMATIONINFORMATIONINFORMATION", "FLOW")).toEqual(["INFORMATIONINFORMATIONINFORMATION FLOW"]);
  });

  it("guard (« GET » then a path): one token, lower line starts with « / »: space kept", () => {
    expect(wrapped("GETGETGETGETGETGETGETGETGETGETGETGETGET", "/v3/networks")).toEqual([
      "GETGETGETGETGETGETGETGETGETGETGETGETGET /v3/networks",
    ]);
  });

  it("guard: upper line with SEVERAL tokens, lower line starts lowercase: space kept (the junction happens, J1 does not apply)", () => {
    expect(wrapped("un texte de plusieurs mots qui remplit la cellule en entier ici", "suite")).toEqual([
      "un texte de plusieurs mots qui remplit la cellule en entier ici suite",
    ]);
  });
});

describe("recomposeCellText — wrap junction, rule J2 (ASCII hyphen or underscore)", () => {
  it("J2 (25/25): upper line ends with « - »: « mots- » + « cles. » joined WITHOUT space, the hyphen stays", () => {
    // FAILS WITH (today): expected [ 'des mots- cles.' ] shape to equal [ '…mots-cles.' ] (a space is written after the hyphen).
    const upper = "un texte qui remplit la cellule avec des mots-";
    expect(wrapped(upper, "cles.")).toEqual([`${upper}cles.`]);
  });

  it("J2: upper line ends with « _ »: joined WITHOUT space, the underscore stays", () => {
    const upper = "un texte qui remplit la cellule avec le_nom_";
    expect(wrapped(upper, "complet")).toEqual([`${upper}complet`]);
  });

  it("limit (written): upper line ends with an EM DASH « — » (outside the rule): space kept", () => {
    const upper = "un texte qui remplit la cellule avec des mots —";
    expect(wrapped(upper, "cles.")).toEqual([`${upper} cles.`]);
  });
});

/**
 * A BULLET OPENING THE LOWER LINE ENDS THE WRAP (10/12/2026). Real case: tender 10-lpc p36, a framed one-column box:
 * « …our work involves: » fills the cell, so the next line was read as its wrap and the first item glued to the
 * paragraph, « our work involves: • carrying out extensive research ». A bullet never continues a sentence.
 */
describe("recomposeCellText — a bullet opening the lower line ends the wrap (10-lpc p36)", () => {
  it("🔴 a filled line then « • carrying out… »: two lines", () => {
    const upper = "recommendations on future rates. To carry out these functions, our work involves:";
    expect(wrapped(upper, "• carrying out")).toEqual([upper, "• carrying out"]);
  });

  it("a dash is not a bullet here: « - » opening the lower line still continues the wrap", () => {
    const upper = "the range runs from the lowest value recorded in the year up to the";
    expect(wrapped(upper, "- highest")).toEqual([`${upper} - highest`]);
  });
});

describe("recomposeCellText — « the next word did not fit » needs sizes at most a point apart (review of 15/12/2026)", () => {
  /** A visual line of glyphs `size` high and `advance` wide, from the left margin. */
  const line = (text: string, y: number, size: number, advance: number): Fragment[] =>
    [...text].map((ch, i) => ({ text: ch, x: WIDE.left + 1 + i * advance, y, width: advance, height: size }));
  // Upper line: 8 pt, ends at 77 % of the cell (no wrap by fill); the lower line's first word, 120 pt wide, could not
  // have fitted in the 80 pt left.
  const upper = line("alpha beta gamma delta epsilon", 700, 8, 9.2);

  it("control: the same size on both lines, the lines are one", () => {
    expect(recomposeCellText([...upper, ...line("zetazetaze end", 690, 8, 12)], WIDE)).toHaveLength(1);
  });

  it("a lower line set two points apart is never the upper line's wrap (06-sshrcs p45, a 13 pt rate over an 11 pt list)", () => {
    // Failure value: one line, the two sizes re-joined as one sentence.
    expect(recomposeCellText([...upper, ...line("zetazetaze end", 686, 10, 12)], WIDE)).toHaveLength(2);
  });

  it("a lower line one point smaller still continues it (10-lpc p24, « copied to » 12 pt over its 11 pt address)", () => {
    // Failure value: two lines, « … copied to » cut from « lpc@lowpay.gov.uk, as an attachment. ».
    expect(recomposeCellText([...upper, ...line("zetazetaze end", 691, 7, 12)], WIDE)).toHaveLength(1);
  });
});

/**
 * A FILLED LINE IS NO WRAP OF THE LINE A PARAGRAPH'S SPACE BELOW IT (17/12/2026). Real cases: tender 10-lpc p36, p37,
 * p41, framed one-column boxes of justified text: « …for 2028, 2029 and beyond. » ends its paragraph at 85.5 % of the
 * cell, past `WRAP_FILL_RATIO`, and « We will commission… » sits 25.1 pt below it where the box's lines are 17.0 pt
 * apart (0.68 em more). The fill armed the wrap and the two paragraphs became one sentence.
 */
describe("recomposeCellText — a filled line then a line a paragraph's space below: two lines (10-lpc p37)", () => {
  it("🔴 the fill does not join a line further below than the cell's pitch", () => {
    // FAILS WITH (17/12/2026): AssertionError: expected [ Array(1) ] to deeply equal [ …(2) ] — « …beyond. We will
    // commission », the third line joined.
    const lines = recomposeCellText(
      [
        ...filled("the first paragraph of the box runs on and on until the end", 700, 0.96),
        ...filled("and it ends there beyond.", 690, 0.9),
        ...filled("We will commission", 674, 0.3),
      ],
      WIDE,
    ).map((line) => line.text);
    expect(lines).toEqual([
      "the first paragraph of the box runs on and on until the end and it ends there beyond.",
      "We will commission",
    ]);
  });

  it("a filled line going on in mid-sentence still joins, however far below (48-Programme p5: a subscript made the pitch a few points)", () => {
    // Failure value: two lines, « …there » cut from « and goes on ».
    const lines = recomposeCellText(
      [
        ...filled("the first paragraph of the box runs on and on until the end", 700, 0.96),
        ...filled("and it does not end there", 690, 0.9),
        ...filled("and goes on", 674, 0.3),
      ],
      WIDE,
    );
    expect(lines).toHaveLength(1);
  });

  it("control: the same three lines at the cell's pitch are one", () => {
    const lines = recomposeCellText(
      [
        ...filled("the first paragraph of the box runs on and on until the end", 700, 0.96),
        ...filled("and it ends there beyond.", 690, 0.9),
        ...filled("We will commission", 680, 0.3),
      ],
      WIDE,
    );
    expect(lines).toHaveLength(1);
  });
});
