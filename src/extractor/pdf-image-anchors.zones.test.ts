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

describe("readPageWithImages: inside a zone, boxed blocks do not split a cell (04/12/2026, booklet p13)", () => {
  it("a column of boxed blocks and a picture stays one cell, read top to bottom, picture at its height", () => {
    const page = [
      run("7.Diversité", 60, 780, 180),
      run("NOUS CÉLÉBRONS", 60, 750, 180),
      run("gauche 0", 60, 700, 180),
      run("gauche 1", 60, 688, 180),
      run("8.Environnement", 290, 540, 200),
      run("droite 0", 290, 500, 200),
      run("droite 1", 290, 488, 200),
    ];
    const picture = (id: string, xMin: number, xMax: number, top: number, bottom: number) => ({
      top,
      bottom,
      xMin,
      xMax,
      blocks: [{ kind: "image" as const, ref: { sha256: id, mimeType: "image/png" } }],
    });
    const anchors = [picture("mains", 290, 500, 760, 600), picture("salon", 60, 240, 640, 520)];
    // Every text block drawn in its own box, as a Canva page does.
    const frames = [
      { top: 792, bottom: 776, left: 55, right: 245 },
      { top: 762, bottom: 746, left: 55, right: 245 },
      { top: 712, bottom: 684, left: 55, right: 245 },
      { top: 552, bottom: 536, left: 285, right: 495 },
      { top: 512, bottom: 484, left: 285, right: 495 },
    ];
    const plan = createPagePlanReader({ cut: 270, all: [270], zones: [{ top: 800, bottom: 480, cuts: [270] }] });
    // Failure value: an empty two-cell table, then one small table per boxed block, the pictures in the wrong ones.
    expect(labels(readPageWithImages(page, anchors, plan, { layout: "rows", frames: frames }, toBlocks))).toEqual([
      "table(7.Diversité+NOUS CÉLÉBRONS+gauche 0+gauche 1+image | image+8.Environnement+droite 0+droite 1)",
    ]);
  });
});

describe("readPageWithImages: a title is lifted above a zone only over running text (04/12/2026, booklet p13)", () => {
  it("a column opened by a heading, its neighbour opened by a picture: the heading stays in its cell", () => {
    const headingRun = { text: "7.Diversité", x: 60, y: 780, width: 180, height: 16, fontSize: 16 } as never;
    const page = [
      headingRun,
      run("gauche 0", 60, 700, 180),
      run("gauche 1", 60, 688, 180),
      run("droite 0", 290, 500, 200),
      run("droite 1", 290, 488, 200),
    ];
    const picture = {
      top: 790,
      bottom: 600,
      xMin: 290,
      xMax: 500,
      blocks: [{ kind: "image" as const, ref: { sha256: "mains", mimeType: "image/png" } }],
    };
    const plan = createPagePlanReader({ cut: 270, all: [270], zones: [{ top: 800, bottom: 480, cuts: [270] }] });
    const headings = (segment: { text: string; fontSize: number }[][]): IRBlock[] =>
      segment.map((line) =>
        line[0]!.fontSize >= 14
          ? { kind: "heading", level: 2, inlines: [{ text: line.map((it) => it.text).join(" ") }] }
          : { kind: "paragraph", inlines: [{ text: line.map((it) => it.text).join(" ") }] },
      );
    // Failure value: "7.Diversité" above the table (an image counted as running text).
    expect(labels(readPageWithImages(page, [picture], plan, { layout: "rows" }, headings))).toEqual([
      "table(7.Diversité+gauche 0+gauche 1 | image+droite 0+droite 1)",
    ]);
  });
});

describe("readPageWithImages: a cell holding only a published picture is still a cell (06/12/2026, booklet p5)", () => {
  const picture = (id: string, xMin: number, xMax: number, top: number, bottom: number) => ({
    top,
    bottom,
    xMin,
    xMax,
    blocks: [{ kind: "image" as const, ref: { sha256: id, mimeType: "image/png" } }],
  });

  it("a list on the left, a picture alone on the right: one row of two cells, the picture beside the list", () => {
    const page = [
      run("Titre", 50, 780, 500),
      ...[0, 1, 2].map((line) => run(`L${String(line)}`, 50, 700 - line * 12, 250)),
      run("Pied", 50, 560, 500),
    ];
    const plan = createPagePlanReader({ cut: 366, all: [366], zones: [{ top: 712, bottom: 600, cuts: [366] }] });
    // Failure value: the list as plain prose and the picture alone at the end of the page (its cell had no text, so the
    // zone read as ONE band and the picture was « forgotten »).
    expect(
      labels(readPageWithImages(page, [picture("v", 380, 560, 690, 620)], plan, { layout: "rows" }, toBlocks)),
    ).toEqual(["Titre", "table(L0+L1+L2 | image)", "Pied"]);
  });

  it("the picture on the left, the text on the right: the cells keep the page's order", () => {
    const page = [...[0, 1].map((line) => run(`T${String(line)}`, 300, 700 - line * 12, 250))];
    const plan = createPagePlanReader({ cut: 270, all: [270], zones: [{ top: 712, bottom: 600, cuts: [270] }] });
    expect(
      labels(readPageWithImages(page, [picture("p", 40, 250, 705, 610)], plan, { layout: "rows" }, toBlocks)),
    ).toEqual(["table(image | T0+T1)"]);
  });
});

describe("readPageWithImages: a zone of pictures with no text is one row of pictures at its height (06/12/2026, booklet p14)", () => {
  const picture = (id: string, xMin: number, xMax: number, top: number, bottom: number) => ({
    top,
    bottom,
    xMin,
    xMax,
    blocks: [{ kind: "image" as const, ref: { sha256: id, mimeType: "image/png" } }],
  });

  it("a logo beside a photo, between the text and a banner: one row of two pictures, before the banner", () => {
    const page = [run("Titre", 50, 780, 500), run("Texte", 50, 760, 500), run("14", 500, 40, 10)];
    const plan = createPagePlanReader({ cut: 280, all: [280], zones: [{ top: 720, bottom: 500, cuts: [280] }] });
    const pictures = [
      picture("logo", 60, 260, 680, 560),
      picture("photo", 300, 560, 715, 505),
      picture("banner", 40, 560, 470, 380),
    ];
    // Failure value: the banner placed, then the page number, then the logo and the photo alone at the end of the page
    // (their zone had no text, so no band of it was read and both were « forgotten »).
    expect(labels(readPageWithImages(page, pictures, plan, { layout: "rows" }, toBlocks))).toEqual([
      "Titre",
      "Texte",
      "table(image | image)",
      "image",
      "14",
    ]);
  });
});

describe("readPageWithImages: a photo inside an article's columns goes under its table, with its caption (the owner, 06/12/2026, newspaper sd-2479793 p1: « sors la photo du table »)", () => {
  it("the photo of a zone nested beside a sidebar, within one column, stays in its cell", () => {
    const small = (text: string, x: number, y: number, width: number) =>
      ({ text, x, y, width, height: 8, fontSize: 8 }) as never;
    const page = [
      ...[0, 1, 2, 3].flatMap((line) => [
        run(`S${String(line)}`, 20, 740 - line * 12, 150),
        run(`A${String(line)}`, 200, 740 - line * 12, 100),
        run(`B${String(line)}`, 330, 740 - line * 12, 100),
      ]),
      small("Joëlle Kuntz, marraine", 330, 590, 100),
      small("de l'édition 2009", 330, 580, 90),
      run("B9 and the column goes on under it", 330, 560, 100),
    ];
    const photo = {
      top: 690,
      bottom: 600,
      xMin: 330,
      xMax: 430,
      blocks: [{ kind: "image" as const, ref: { sha256: "p", mimeType: "image/png" } }],
    };
    // The sidebar's portrait, its small text under it: it stays in its cell, the text with it (failure value: the portrait
    // lifted under the table too, the sidebar's small lines taken as its caption).
    const portrait = {
      top: 700,
      bottom: 650,
      xMin: 20,
      xMax: 170,
      blocks: [{ kind: "image" as const, ref: { sha256: "q", mimeType: "image/png" } }],
    };
    page.push(small("sidebar small text", 20, 640, 100));
    const plan = createPagePlanReader({
      cut: 185,
      all: [185, 315],
      zones: [{ top: 748, bottom: 550, cuts: [185], inner: [undefined, [{ top: 748, bottom: 550, cuts: [315] }]] }],
    });
    // Failure value: the photo inside the right column, its caption read as two lines of that column.
    // Within one column, the photo stays in its cell (the owner, 06/12/2026: it leaves only when it straddles columns,
    // where no cell across them is possible).
    expect(labels(readPageWithImages(page, [photo, portrait], plan, { layout: "rows" }, toBlocks))).toEqual([
      "table(S0+S1+S2+S3+image+sidebar small text | A0+A1+A2+A3 | B0+B1+B2+B3+image+Joëlle Kuntz, marraine+de l'édition 2009+B9 and the column goes on under it)",
    ]);
  });

  it("a photo within one column above, straddling the columns under it, leaves the table with its caption (sd-2479793 p1)", () => {
    const small = (text: string, x: number, y: number, width: number) =>
      ({ text, x, y, width, height: 8, fontSize: 8 }) as never;
    const page = [
      ...[0, 1, 2, 3].flatMap((line) => [
        run(`S${String(line)}`, 20, 740 - line * 12, 150),
        run(`A${String(line)}`, 200, 740 - line * 12, 100),
        run(`B${String(line)}`, 330, 740 - line * 12, 100),
      ]),
      small("Joëlle Kuntz, marraine", 320, 590, 100),
      run("A9 under the photo", 200, 560, 150),
      run("B9 under the photo", 370, 560, 60),
    ];
    const photo = {
      top: 690,
      bottom: 600,
      xMin: 320,
      xMax: 430,
      blocks: [{ kind: "image" as const, ref: { sha256: "p", mimeType: "image/png" } }],
    };
    // The article's gutter is 315 beside the photo, 360 under it: the photo covers 23 % of the left column under it.
    const plan = createPagePlanReader({
      cut: 185,
      all: [185, 315],
      zones: [
        {
          top: 748,
          bottom: 550,
          cuts: [185],
          inner: [
            undefined,
            [
              {
                top: 748,
                bottom: 550,
                cuts: [315],
                steps: [
                  [
                    { x: 315, top: 748, bottom: 580 },
                    { x: 360, top: 580, bottom: 550 },
                  ],
                ],
              },
            ],
          ],
        },
      ],
    });
    const out = labels(readPageWithImages(page, [photo], plan, { layout: "rows" }, toBlocks));
    // Failure value: the photo in the right cell, though it straddles the columns under it (the owner, 06/12/2026:
    // « quand je dis chevauche, c'est l'image d'Alouette »).
    expect(out.at(-1)).toBe("table(image+Joëlle Kuntz, marraine)");
  });
});

describe("the caption of a photo out of the table: under it, within its width, in a face apart (the owner, 06/12/2026)", () => {
  // Body 10 pt; the article's right column at 330, the photo 270-430 straddling its gutter (315: 35 % of the left column), above its foot.
  const photo = {
    top: 690,
    bottom: 600,
    xMin: 270,
    xMax: 430,
    blocks: [{ kind: "image" as const, ref: { sha256: "p", mimeType: "image/png" } }],
  };
  const plan = () =>
    createPagePlanReader({
      cut: 185,
      all: [185, 315],
      zones: [{ top: 748, bottom: 550, cuts: [185], inner: [undefined, [{ top: 748, bottom: 550, cuts: [315] }]] }],
    });
  const under = (lines: never[]) => [
    ...[0, 1, 2, 3].flatMap((line) => [
      run(`S${String(line)} the sidebar text goes on`, 20, 740 - line * 12, 150),
      run(`A${String(line)} the left column goes on`, 200, 740 - line * 12, 100),
      run(`B${String(line)} the right column goes on`, 330, 740 - line * 12, 100),
    ]),
    ...lines,
    run("B9 the column goes on under it", 330, 560, 100),
  ];
  const line = (text: string, x: number, y: number, width: number, extra: object = {}) =>
    ({ text, x, y, width, height: 10, fontSize: 10, ...extra }) as never;
  /** Bold runs come out `strong`, as the paragraph builder marks them. */
  const marked = (segment: { text: string; isBold?: boolean }[][]): IRBlock[] =>
    segment.map((runs) => ({
      kind: "paragraph",
      inlines: runs.map((it) =>
        it.isBold === true ? { text: it.text, marks: ["strong" as const] } : { text: it.text },
      ),
    }));
  const read = (lines: never[]) =>
    labels(readPageWithImages(under(lines), [photo], plan(), { layout: "rows" }, marked));

  it("the next column's line, starting just past the photo's right edge on the caption's height, stays out of it (sd-2479793 p1)", () => {
    expect(
      read([line("Joëlle Kuntz,", 330, 590, 90, { isBold: true }), line("monde. Qu'ils", 432, 590, 60)]).at(-1),
    ).toBe("table(image+Joëlle Kuntz,)");
  });

  it("bold lines of the body's size, flush left under the photo, are its caption", () => {
    expect(
      read([
        line("Joëlle Kuntz,", 330, 590, 90, { isBold: true }),
        line("marraine", 330, 578, 60, { isBold: true }),
      ]).at(-1),
    ).toBe("table(image+Joëlle Kuntz, marraine)");
  });

  it("a centred line under the photo is its caption: no alignment asked (the owner, 06/12/2026: « I was wrong about x align »)", () => {
    // Failure value: "table(image)" (the rule of the morning asked the caption flush with the photo's left edge;
    // `sd-5832532` p1 centres « Video on iPhone with OpenScape Mobile Client » under its phone).
    const lines = [
      line("Joëlle Kuntz,", 345, 590, 70, { fontSize: 8, height: 8 }),
      line("marraine", 360, 580, 40, { fontSize: 8, height: 8 }),
    ];
    expect(read(lines).at(-1)).toBe("table(image+Joëlle Kuntz, marraine)");
  });

  it("a line running past the photo's right edge is no caption: the column's text, though smaller", () => {
    // Failure value: the fragments within the width taken, the rest of the line left in the column (`sd-2479793` p1).
    const lines = [
      line("pondre par", 330, 590, 40, { fontSize: 8, height: 8 }),
      line("une formule toute", 372, 590, 70, { fontSize: 8, height: 8 }),
    ];
    expect(read(lines).at(-1)).toBe("table(image)");
  });

  it("a roman line of the body's size in another font than the body's is a caption (`sd-5832532` p3: StagSans-Book under a StagSans-Light body)", () => {
    // Failure value: "table(image)" (only weight, slant and size told a caption apart).
    expect(read([line("UC contacts on iPad", 330, 590, 90, { fontId: "book" })]).at(-1)).toBe(
      "table(image+UC contacts on iPad)",
    );
  });

  it("a roman line of the body's size is no caption", () => {
    expect(read([line("Joëlle Kuntz, marraine", 330, 590, 90)]).at(-1)).toBe("table(image)");
  });
});

describe("the share of each column decides: a cell across the columns an image covers by more than half (the owner, 06/12/2026)", () => {
  it("100 % of the middle column, 60 % of the right one, 26 % of the left one: a cell across the middle and the right", () => {
    const page = [0, 1, 2, 3].flatMap((line) => [
      run(`L${String(line)}`, 50, 740 - line * 12, 140),
      run(`M${String(line)}`, 210, 740 - line * 12, 140),
      run(`R${String(line)}`, 370, 740 - line * 12, 140),
    ]);
    const photo = {
      top: 690,
      bottom: 600,
      xMin: 158,
      xMax: 456,
      blocks: [{ kind: "image" as const, ref: { sha256: "p", mimeType: "image/png" } }],
    };
    // A sidebar line at 40 holds the article's zone, as on the newspaper; the article's columns 50-200-360-510.
    const plan = createPagePlanReader({
      cut: 45,
      all: [45, 200, 360],
      zones: [{ top: 748, bottom: 550, cuts: [45], inner: [undefined, [{ top: 748, bottom: 700, cuts: [200, 360] }]] }],
    });
    const blocks = readPageWithImages(page, [photo], plan, { layout: "rows" }, toBlocks);
    const table = blocks.find((block) => block.kind === "table") as Extract<IRBlock, { kind: "table" }>;
    // Failure value: the photo out of the table (its 26 % of the left column taken as a straddle).
    expect(
      table.rows.map((row) => row.cells.map((cell) => [labels(cell.blocks).join("+"), cell.colspan ?? 1])),
    ).toEqual([
      [
        ["L0+L1+L2+L3", 1],
        ["M0+M1+M2+M3", 1],
        ["R0+R1+R2+R3", 1],
      ],
      [["image", 2]],
    ]);
  });
});

describe("a photo under the columns of a band, in no cell, gets a cell across the columns it covers (06/12/2026, `sd-5832532` p3)", () => {
  it("the iPad over more than half of the two left columns, beside the long right one: a row of its own, one cell across both", () => {
    const small = (text: string, x: number, y: number, width: number) =>
      ({ text, x, y, width, height: 8, fontSize: 8 }) as never;
    const page = [
      ...[0, 1, 2, 3].flatMap((line) => [
        run(`A${String(line)} the first column goes on`, 40, 740 - line * 12, 150),
        run(`B${String(line)} the second column goes on`, 210, 740 - line * 12, 150),
      ]),
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((line) =>
        run(`C${String(line)} the third column`, 400, 740 - line * 12, 150),
      ),
      small("UC contacts on iPad", 40, 590, 120),
      run("OpenScape Mobile Pro V10", 440, 40, 80),
    ];
    const ipad = {
      top: 690,
      bottom: 600,
      xMin: 40,
      xMax: 360,
      blocks: [{ kind: "image" as const, ref: { sha256: "ipad", mimeType: "image/png" } }],
    };
    const plan = createPagePlanReader({
      cut: 385,
      all: [385],
      zones: [{ top: 748, bottom: 580, cuts: [385], inner: [[{ top: 748, bottom: 700, cuts: [200] }], undefined] }],
    });
    const blocks = readPageWithImages(page, [ipad], plan, { layout: "rows" }, toBlocks);
    // It covers more than half of each of the two left columns: a row of its own under them, one cell across both
    // (the owner, 06/12/2026: « si ça dépasse 50 % de la largeur d'une colonne supplémentaire, colspan »); the third
    // column runs down both rows. Failure value: the photo out of the table, under it.
    expect(labels(blocks)).toEqual([
      "table(A0 the first column goes on+A1 the first column goes on+A2 the first column goes on+A3 the first column goes on | B0 the second column goes on+B1 the second column goes on+B2 the second column goes on+B3 the second column goes on | C0 the third column+C1 the third column+C2 the third column+C3 the third column+C4 the third column+C5 the third column+C6 the third column+C7 the third column+C8 the third column+C9 the third column / image+UC contacts on iPad)",
      "OpenScape Mobile Pro V10",
    ]);
    const table = blocks[0] as Extract<IRBlock, { kind: "table" }>;
    expect(table.rows.map((row) => row.cells.map((cell) => [cell.colspan ?? 1, cell.rowspan ?? 1]))).toEqual([
      [
        [1, 1],
        [1, 1],
        [1, 2],
      ],
      [[2, 1]],
    ]);
  });
});
