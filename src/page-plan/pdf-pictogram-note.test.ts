/** The row of a pictogram and its note: the facts measured on it, and the `columns` block it becomes when the family
 *  « pictogram note » holds it (`./families/pictogram-note.ts`). */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import type { ImageAnchor } from "../model";
import { pictogramNoteColumns, pictogramNoteFactsOf } from "./pdf-pictogram-note";
import type { PdfTextRun } from "../extractor/pdf-source";

const run = (text: string, x: number, y: number, width = 200): PdfTextRun =>
  ({ text, x, y, width, height: 10, fontSize: 10 }) as unknown as PdfTextRun;
const image: IRBlock = { kind: "image", ref: { sha256: "a", mimeType: "image/png", widthPt: 49 } };
const paragraph = (text: string): IRBlock => ({ kind: "paragraph", inlines: [{ text }] });
/** A 49 x 49 pt pictogram from y 240 to 289, at x 80. */
const pictogram: ImageAnchor = { top: 289, bottom: 240, xMin: 80, xMax: 129, blocks: [image] };
/** Two lines beside it, within its height. */
const note = [[run("See the section", 140, 275)], [run("for more.", 140, 262)]];

describe("pictogramNoteFactsOf", () => {
  it("reads the picture's box and declared width, the note's lines and baselines, and how far it reaches past", () => {
    // FAILS WITH (16/12/2026): Error: Cannot find module './pdf-pictogram-note' — not measured yet.
    expect(pictogramNoteFactsOf(pictogram, note)).toEqual({
      pictureWidth: 49,
      pictureHeight: 49,
      declaredWidth: 49,
      noteLines: 2,
      noteBaselines: 2,
      overshoot: 0,
    });
    // A note whose first line rises 6 pt above the picture's top (285 + 10 = 295).
    expect(pictogramNoteFactsOf(pictogram, [[run("Top", 140, 285)], ...note])?.overshoot).toBe(6);
  });

  it("counts one baseline for two runs of one line, and none for a blank line", () => {
    const facts = pictogramNoteFactsOf(pictogram, [
      [run("See", 140, 275), run("the", 170, 275.4)],
      [run(" ", 140, 262)],
    ]);
    expect(facts?.noteLines).toBe(1);
    expect(facts?.noteBaselines).toBe(1);
  });

  it("measures nothing for a picture without a box or a note without ink", () => {
    expect(pictogramNoteFactsOf({ top: 289, xMin: 80, blocks: [image] }, note)).toBeUndefined();
    expect(pictogramNoteFactsOf(pictogram, [[run(" ", 140, 262)]])).toBeUndefined();
  });
});

describe("pictogramNoteColumns", () => {
  const pictureBand: PdfTextRun[][] = [];
  const pictures = (band: PdfTextRun[][]): readonly ImageAnchor[] | undefined =>
    band === pictureBand ? [pictogram] : undefined;
  const cells = [[image], [paragraph("See the section for more.")]];

  it("makes the row two columns in page order, the picture alone in its own", () => {
    expect(pictogramNoteColumns([pictureBand, note], cells, pictures)).toEqual({ kind: "columns", cells });
    const flipped = [cells[1]!, cells[0]!];
    expect(pictogramNoteColumns([note, pictureBand], flipped, pictures)).toEqual({ kind: "columns", cells: flipped });
  });

  it("counts a picture painted twice at one place as one, published once (06-sshrcs p55: 0.5 pt apart)", () => {
    // FAILS WITH (16/12/2026): AssertionError: expected undefined to deeply equal { kind: 'columns', … } — two
    // pictures in the cell, abstained.
    const repaint = { ...pictogram, top: 288.5, bottom: 239.5 };
    const twice = (band: PdfTextRun[][]) => (band === pictureBand ? [pictogram, repaint] : undefined);
    expect(pictogramNoteColumns([pictureBand, note], [[image, image], cells[1]!], twice)).toEqual({
      kind: "columns",
      cells,
    });
    const other: IRBlock = { kind: "image", ref: { sha256: "b", mimeType: "image/png", widthPt: 49 } };
    const elsewhere = { ...pictogram, xMin: 90, xMax: 139, blocks: [other] };
    const two = (band: PdfTextRun[][]) => (band === pictureBand ? [pictogram, elsewhere] : undefined);
    expect(pictogramNoteColumns([pictureBand, note], [[image, other], cells[1]!], two)).toBeUndefined();
  });

  it("leaves any other row alone: three bands, no picture cell, two pictures, a caption with the picture, a long note", () => {
    expect(pictogramNoteColumns([pictureBand, note, note], [...cells, cells[1]!], pictures)).toBeUndefined();
    expect(pictogramNoteColumns([note, note], cells, pictures)).toBeUndefined();
    expect(
      pictogramNoteColumns([pictureBand, note], cells, (band) =>
        band === pictureBand ? [pictogram, { ...pictogram, xMin: 200, xMax: 249 }] : undefined,
      ),
    ).toBeUndefined();
    expect(
      pictogramNoteColumns([pictureBand, note], [[image, paragraph("Figure 1")], cells[1]!], pictures),
    ).toBeUndefined();
    const long = [...note, [run("a third line", 140, 249)]];
    expect(pictogramNoteColumns([pictureBand, long], cells, pictures)).toBeUndefined();
  });
});
