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
