/** Which runs read as a figure's labels by their geometry alone (`./figure-labels.ts`), the student that replaced Word's
 *  `/Artifact` marks on 09/12/2026. Synthetic runs and marks, sizes and places of a report's line chart. */
import { describe, expect, it } from "vitest";

import { figureLabels, type LabelRun } from "./figure-labels";
import type { FigureMark } from "./vector-figures";

const run = (text: string, x: number, y: number, fontSize = 9, width = 30): LabelRun => ({
  text,
  x,
  y,
  width,
  fontSize,
  isRotated: false,
});
const page = { width: 612, height: 792 };
const labelsOf = (
  runs: readonly LabelRun[],
  marks: readonly FigureMark[] = [],
  tables: readonly { xMin: number; xMax: number; yMin: number; yMax: number }[] = [],
): string[] => runs.filter((r) => figureLabels(runs, marks, tables, page).has(r)).map((r) => r.text);

describe("figureLabels", () => {
  it("🔴 a prose line our reader split into short runs is prose: none of its runs, nor its last line, is a label", () => {
    // 19-pmogo p10 (14/12/2026): the sentence above the diagram came in eight runs of 1 to 4 words, each a « label », and
    // the diagram's picture took the paragraph.
    const pieces = ["Effectuer un c", "ontrôle", "du", "rendement annuel du PMOGO", ", et", "s’assurer que le p"];
    let x = 72;
    const line = pieces.map((text) => {
      const piece = run(text, x, 653.6, 10, text.length * 4.5);
      x += piece.width + (text.endsWith(" ") ? 0 : 0.5);
      return piece;
    });
    const tail = [run("résident signale", x + 2.5, 653.6, 10, 64), run("les lacunes en", x + 69, 653.6, 10, 56.6)];
    const last = run("matière de conformité au SCT.", 72, 641.5, 10, 123.6);
    // FAILS WITH: the eight runs and the last line taken as labels.
    expect(labelsOf([...line, ...tail, last])).toEqual([]);
  });

  it("🔴 a prose line whose runs sit a hundredth of a point apart in height is still one line (review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected [ 'Effectuer un contrôle', …(3) ] to deeply equal [] (sorted by exact height,
    // the runs interleaved and the stretch broke).
    const words = [
      "Effectuer un contrôle",
      "du rendement annuel du",
      "PMOGO, et s’assurer que",
      "le président signale",
    ];
    const heights = [653.6, 653.61, 653.6, 653.61];
    let x = 72;
    const line = words.map((text, i) => {
      const piece = run(text, x, heights[i]!, 10, text.length * 4.5);
      x += piece.width + 2.5;
      return piece;
    });
    expect(labelsOf(line)).toEqual([]);
  });

  it("labels of one axis, a word's width apart, are no prose line", () => {
    const axis = ["2019-20", "2020-21", "2021-22", "2022-23", "2023-24"].map((text, i) => run(text, 100 + 40 * i, 268));
    const legend = ["Eligible", "applications", "Awards", "Eligible", "applications", "Awards"].map((text, i) =>
      run(text, 100 + 40 * i, 250),
    );
    // Failure value: [] (eleven labels read as one sentence).
    expect(labelsOf([...axis, ...legend])).toHaveLength(11);
  });

  it("takes a short upright run, never a run of twelve words or more", () => {
    const prose = run("one two three four five six seven eight nine ten eleven twelve", 72, 600, 11, 400);
    expect(labelsOf([run("2019-20", 196, 268), prose])).toEqual(["2019-20"]);
  });

  it("leaves a short line set right under a prose line of its size: the end of that paragraph", () => {
    const prose = run(
      "Note the total allocation is one hundred and twenty five awards per year here",
      72,
      223,
      10,
      460,
    );
    const end = run("Only eligible applicants receive an award.", 150, 209, 10, 300);
    expect(labelsOf([prose, end])).toEqual([]);
  });

  it("leaves a run inside a filled shape a cell high (a shaded table cell), keeps one inside a tall bar", () => {
    const cell: FigureMark = { kind: "fill", xMin: 60, xMax: 200, yMin: 395, yMax: 412, shapes: [] };
    const bar: FigureMark = {
      kind: "fill",
      xMin: 300,
      xMax: 330,
      yMin: 100,
      yMax: 300,
      shapes: [
        [
          { x: 300, y: 100 },
          { x: 330, y: 300 },
        ],
      ],
    };
    expect(labelsOf([run("Year", 70, 400), run("72,547", 302, 200)], [cell, bar])).toEqual(["72,547"]);
  });

  it("leaves a run inside a detected table, unless that table holds a chart's ink (an oblique stroke)", () => {
    const table = { xMin: 50, xMax: 550, yMin: 100, yMax: 400 };
    const inTable = [run("29.5", 300, 300)];
    expect(labelsOf(inTable, [], [table])).toEqual([]);
    const line: FigureMark = {
      kind: "stroke",
      xMin: 100,
      xMax: 200,
      yMin: 150,
      yMax: 250,
      line: { x1: 100, y1: 150, x2: 200, y2: 250 },
    };
    expect(labelsOf(inTable, [line], [table])).toEqual(["29.5"]);
  });

  it("never takes a turned run", () => {
    expect(labelsOf([{ ...run("Axis", 100, 300), isRotated: true }])).toEqual([]);
  });
});

describe("figureLabels: bounded against a hostile page (review 10/12/2026)", () => {
  it("reads 3 000 runs in a table of 3 000 strokes, beside 3 000 prose lines and 3 000 cells, in a few milliseconds", () => {
    const short = Array.from({ length: 3000 }, (_, i) => run(`v${i}`, 100, i * 0.25, 9));
    const prose = Array.from({ length: 3000 }, (_, i) =>
      run("one two three four five six seven eight nine ten eleven twelve", 400, 2000 + i * 20, 11, 100),
    );
    const strokes: FigureMark[] = Array.from({ length: 3000 }, (_, i) => ({
      kind: "stroke",
      xMin: 90,
      xMax: 200,
      yMin: i * 0.25,
      yMax: i * 0.25,
      line: { x1: 90, y1: i * 0.25, x2: 200, y2: i * 0.25 },
    }));
    const cells: FigureMark[] = Array.from({ length: 3000 }, (_, i) => ({
      kind: "fill",
      xMin: 500,
      xMax: 510,
      yMin: 3000 + i * 30,
      yMax: 3010 + i * 30,
    }));
    const started = performance.now();
    const labels = figureLabels(
      [...short, ...prose],
      [...strokes, ...cells],
      [{ xMin: 80, xMax: 300, yMin: -1, yMax: 800 }],
      {
        width: 612,
        height: 100_000,
      },
    );
    expect(performance.now() - started).toBeLessThan(150);
    // Failure value: the short runs taken for labels (the table holds no chart ink).
    expect(labels.size).toBe(0);
  });
});
