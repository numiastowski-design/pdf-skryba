/** A page read on the zones the page columns declared (`pdf-bands.ts#readingZones`), as the reader publishes it: each zone
 *  its own row of cells (04/12/2026, drawn first: two stacked zones are two rows, never one row of N1 + N2 cells). */
import type { IRBlock } from "doc-ir";
import { describe, expect, it } from "vitest";

import { readPageWithImages } from "./pdf";
import { createPagePlanReader } from "./pdf-page-plan";

const run = (text: string, x: number, y: number, width: number) =>
  ({ text, x, y, width, height: 10, fontSize: 10 }) as never;
const toBlocks = (segment: { text: string }[][]): IRBlock[] =>
  segment.map((line) => ({ kind: "paragraph", inlines: [{ text: line.map((it) => it.text).join(" ") }] }));
const labels = (blocks: readonly IRBlock[]): string[] =>
  blocks.map((block) =>
    block.kind === "table"
      ? `table(${block.rows.map((row) => row.cells.map((cell) => labels(cell.blocks).join("+")).join(" | ")).join(" / ")})`
      : "inlines" in block
        ? block.inlines.map((inline) => inline.text).join("")
        : block.kind,
  );

describe("readPageWithImages on declared zones", () => {
  it("two stacked zones are two rows of cells, the title and the foot full width", () => {
    const page = [
      run("Titre", 50, 780, 500),
      ...[0, 1].flatMap((line) => [
        run(`A${String(line)}`, 50, 740 - line * 12, 230),
        run(`B${String(line)}`, 310, 740 - line * 12, 230),
      ]),
      ...[0, 1].flatMap((line) =>
        [50, 190, 310, 440].map((x, column) => run(`C${String(column)}${String(line)}`, x, 600 - line * 12, 100)),
      ),
      run("Pied", 50, 380, 500),
    ];
    const plan = createPagePlanReader({
      cut: 300,
      all: [175, 300, 425],
      zones: [
        { top: 748, bottom: 726, cuts: [300] },
        { top: 608, bottom: 586, cuts: [175, 300, 425] },
      ],
    });
    // Failure value: one table of six cells (every column band in a row grouped, whatever zone it came from).
    expect(labels(readPageWithImages(page, [], plan, { layout: "rows" }, toBlocks))).toEqual([
      "Titre",
      "table(A0+A1 | B0+B1)",
      "table(C00+C01 | C10+C11 | C20+C21 | C30+C31)",
      "Pied",
    ]);
  });
});

describe("readPageWithImages: an image in a zone goes to the cell of its centre (04/12/2026, festival p4)", () => {
  const photo = (id: string, xMin: number, xMax: number, top: number, bottom: number) => ({
    top,
    bottom,
    xMin,
    xMax,
    blocks: [{ kind: "image" as const, ref: { sha256: id, mimeType: "image/png" } }],
  });

  it("four guests: each photo heads its own cell, above the name and the biography", () => {
    const columns = [40, 175, 310, 445];
    const page = [
      run("Vos invités", 150, 760, 300),
      ...columns.flatMap((x, guest) => [
        run(`NOM${String(guest)}`, x, 540, 110),
        ...[0, 1, 2].map((line) => run(`bio${String(guest)}-${String(line)}`, x, 524 - line * 12, 110)),
      ]),
    ];
    const photos = columns.map((x, guest) => photo(`p${String(guest)}`, x, x + 110, 700, 560));
    const plan = createPagePlanReader({
      cut: 162,
      all: [162, 297, 432],
      zones: [{ top: 702, bottom: 488, cuts: [162, 297, 432] }],
    });
    // Failure value: the four photos before the table, all together (each anchor « crossed » no cut but was placed by
    // the page-wide chunking, not in its cell).
    expect(labels(readPageWithImages(page, photos, plan, { layout: "rows" }, toBlocks))).toEqual([
      "Vos invités",
      "table(image+NOM0+bio0-0+bio0-1+bio0-2 | image+NOM1+bio1-0+bio1-1+bio1-2 | image+NOM2+bio2-0+bio2-1+bio2-2 | image+NOM3+bio3-0+bio3-1+bio3-2)",
    ]);
  });
});
