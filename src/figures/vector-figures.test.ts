/** The vector figures of a page: two readings, the text the document declares an artifact and the ink painted around it,
 *  must agree. Synthetic boxes only. Each case has a failure value distinct from the expected one. */
import { describe, expect, it } from "vitest";

import { findVectorFigures, type FigureMark, type FigureRun } from "./vector-figures";

const PAGE = { width: 612, height: 792 };
const run = (text: string, x: number, y: number, extra: Partial<FigureRun> = {}): FigureRun => ({
  text,
  x,
  y,
  width: text.length * 5,
  fontSize: 10,
  isLabel: true,
  isRotated: false,
  ...extra,
});
const bar = (x: number, y: number, w: number, h: number, color = "#336699"): FigureMark => ({
  kind: "fill",
  xMin: x,
  xMax: x + w,
  yMin: y,
  yMax: y + h,
  color,
  shapes: [
    [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ],
  ],
});
const rule = (x1: number, y1: number, x2: number, y2: number): FigureMark => ({
  kind: "stroke",
  xMin: Math.min(x1, x2),
  xMax: Math.max(x1, x2),
  yMin: Math.min(y1, y2),
  yMax: Math.max(y1, y2),
  line: { x1, y1, x2, y2 },
});
/** A bar chart: a title, three value labels, two years, three bars on an axis. */
const chart = (): { runs: FigureRun[]; marks: FigureMark[] } => ({
  runs: [
    run("Loans by year", 150, 460),
    run("72,547", 160, 430),
    run("48,072", 220, 400),
    run("2019", 160, 290),
    run("2020", 220, 290),
  ],
  marks: [bar(160, 305, 20, 120), bar(220, 305, 20, 90), rule(140, 305, 300, 305)],
});

/** The fastest of three runs, in milliseconds. A wall-clock bound is read on the BEST run (11/12/2026): alone these
 *  two cases take 17 to 34 ms and 58 to 66 ms, and they failed only under the load of the full suite or on a cold
 *  first call; a transient pause no longer counts, and the failure values (more than a second) stay far above. */
const fastestOf = (work: () => void): number =>
  Math.min(
    ...Array.from({ length: 3 }, () => {
      const started = performance.now();
      work();
      return performance.now() - started;
    }),
  );

describe("findVectorFigures", () => {
  it("a chart framed by four rules stops at its frame: short texts chained above it stay out (05 p6, 09/12/2026)", () => {
    const { runs, marks } = chart();
    // A table of short texts above the chart, 20 pt apart: the label group chains them down to the chart's title.
    const table = [run("Loans receivable", 140, 560), run("8,508", 260, 540), run("Five-Year Summary", 140, 500)];
    const frame = [
      rule(130, 280, 310, 280),
      rule(310, 280, 310, 475),
      rule(130, 475, 310, 475),
      rule(130, 280, 130, 475),
    ];
    const figures = findVectorFigures([...runs, ...table], [...marks, ...frame], PAGE);
    // Failure value: one figure up to y 570 holding the table, its words drawn into the picture.
    expect(figures).toHaveLength(1);
    expect(figures[0]!.box.yMax).toBeLessThanOrEqual(476);
    expect(figures[0]!.runs.map((r) => r.text)).toEqual(["Loans by year", "72,547", "48,072", "2019", "2020"]);
  });

  it("inside the chart's own frame, a text that is not a label still belongs to the chart (06 p88, p38, 09/12/2026)", () => {
    const { runs, marks } = chart();
    const frame = [
      rule(130, 280, 310, 280),
      rule(310, 280, 310, 475),
      rule(130, 475, 310, 475),
      rule(130, 280, 130, 475),
    ];
    // A chart title of twelve words reads as prose, not as a label.
    const title = run("To what extent do you agree that the process was fair", 135, 466, { isLabel: false });
    const figures = findVectorFigures([...runs, title], [...marks, ...frame], PAGE);
    // Failure value: [] (the title refused the figure, and the chart's labels came out as page text).
    expect(figures).toHaveLength(1);
    expect(figures[0]!.runs.map((r) => r.text)).toContain(title.text);
  });

  it("🔴 a frame far larger than its chart that also holds a paragraph does not bound the figure (review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected [ 'Loans by year', '72,547', …(4) ] to not include 'The loans grew in each of
    // the last tw…' (the frame bounded the figure, and the paragraph became its words).
    const { runs, marks } = chart();
    // A bordered box of about five times the chart's area: the chart on its left, a paragraph on its right.
    const frame = [
      rule(120, 250, 540, 250),
      rule(540, 250, 540, 560),
      rule(120, 560, 540, 560),
      rule(120, 250, 120, 560),
    ];
    // Three lines of prose (one line alone reads as a title: written limit, third review of 14/12/2026).
    const words = [
      "The loans grew in each of the last two years as the programme",
      "reached more of the regions it serves and more of the people",
      "who live there, as the report on the next pages sets out",
    ];
    const paragraph = words.map((text, i) =>
      run(text, 360, 400 - i * 12, { isLabel: false, prose: "long", width: 170 }),
    );
    const figures = findVectorFigures([...runs, ...paragraph], [...marks, ...frame], PAGE);
    expect(figures).toHaveLength(1);
    expect(figures[0]!.runs.filter((r) => words.includes(r.text))).toEqual([]);
  });

  it("🔴 nor does it when its paragraph is narrow: lines of eight words, none of them prose (counter-review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected [ { …(7) }, { …(7) }, { …(7) }, …(5) ] to deeply equal [] (only « long » runs
    // refused the frame).
    const { runs, marks } = chart();
    const frame = [
      rule(120, 250, 540, 250),
      rule(540, 250, 540, 560),
      rule(120, 560, 540, 560),
      rule(120, 250, 120, 560),
    ];
    const lines = Array.from({ length: 8 }, (_, i) =>
      run(`line ${i} of a narrow paragraph set beside it`, 360, 480 - i * 12, { isLabel: false, width: 170 }),
    );
    const figures = findVectorFigures([...runs, ...lines], [...marks, ...frame], PAGE);
    expect(figures).toHaveLength(1);
    expect(figures[0]!.runs.filter((r) => r.text.startsWith("line "))).toEqual([]);
  });

  it("🔴 nor does it when its paragraph is two long lines (fourth review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected [ { …(8) }, { …(8) } ] to deeply equal [] (two lines, under the three of a
    // paragraph).
    const { runs, marks } = chart();
    const frame = [
      rule(120, 250, 540, 250),
      rule(540, 250, 540, 560),
      rule(120, 560, 540, 560),
      rule(120, 250, 120, 560),
    ];
    const words = [
      "The loans grew in each of the last two years as the programme reached more",
      "of the regions it serves and more of the people who live in them today",
    ];
    const paragraph = words.map((text, i) =>
      run(text, 360, 400 - i * 12, { isLabel: false, prose: "long", width: 170 }),
    );
    const figures = findVectorFigures([...runs, ...paragraph], [...marks, ...frame], PAGE);
    expect(figures).toHaveLength(1);
    expect(figures[0]!.runs.filter((r) => words.includes(r.text))).toEqual([]);
  });

  it("🔴 but a frame holding one title line of twelve words still bounds its chart (third review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected [ 'Loans by year', '72,547', …(3) ] to include 'To what extent do you agree
    // that the …' (any run not a label refused the frame).
    const { runs, marks } = chart();
    const frame = [
      rule(120, 250, 540, 250),
      rule(540, 250, 540, 560),
      rule(120, 560, 540, 560),
      rule(120, 250, 120, 560),
    ];
    const title = run("To what extent do you agree that the process was fair", 135, 540, { isLabel: false });
    const figures = findVectorFigures([...runs, title], [...marks, ...frame], PAGE);
    expect(figures).toHaveLength(1);
    expect(figures[0]!.runs.map((r) => r.text)).toContain(title.text);
  });

  it("a framed table with shaded rows is no chart: its texts inside the frame still refuse the figure (05a p1)", () => {
    // Four shaded rows 14 pt high (a cell, not a bar) and a heading label above them.
    const rows = [bar(80, 505, 430, 14, "#dde4ee"), bar(80, 541, 430, 14, "#dde4ee")];
    const frame = [rule(78, 501, 517, 501), rule(517, 501, 517, 573), rule(78, 573, 517, 573), rule(78, 501, 78, 573)];
    const texts = [
      run("Indicateurs financiers", 80, 583),
      run("Indicateur", 85, 560, { isLabel: false }),
      run("2024", 300, 560, { isLabel: false }),
      run("Chiffre d'affaires", 85, 542, { isLabel: false }),
      run("7 120", 300, 542, { isLabel: false }),
    ];
    // Failure value: one figure, the table and its heading drawn into a picture.
    expect(findVectorFigures(texts, [...rows, ...frame], PAGE)).toEqual([]);
  });

  it("a text that is not a label, inside the box but outside any frame, still refuses the figure", () => {
    const { runs, marks } = chart();
    const frame = [
      rule(150, 300, 260, 300),
      rule(260, 300, 260, 440),
      rule(150, 440, 260, 440),
      rule(150, 300, 150, 440),
    ];
    // Failure value: one figure, the note drawn into the picture.
    expect(findVectorFigures([...runs, run("Note", 270, 350, { isLabel: false })], [...marks, ...frame], PAGE)).toEqual(
      [],
    );
  });

  it("a chart whose labels the document declares artifacts, with bars around them, is one figure", () => {
    const { runs, marks } = chart();
    const figures = findVectorFigures(runs, marks, PAGE);
    // Failure value: [] (the chart's labels read as a table, family C of 08/12/2026).
    expect(figures).toHaveLength(1);
    expect(figures[0]!.runs.map((r) => r.text)).toEqual(["Loans by year", "72,547", "48,072", "2019", "2020"]);
    expect(figures[0]!.marks).toHaveLength(3);
    expect(figures[0]!.box.xMin).toBeLessThanOrEqual(140);
    expect(figures[0]!.box.yMax).toBeGreaterThanOrEqual(460);
  });

  it("a run the document does NOT declare an artifact inside the box: no figure, the text stays text", () => {
    const { runs, marks } = chart();
    // Failure value: one figure, and real content drawn into a picture.
    expect(findVectorFigures([...runs, run("Note", 200, 350, { isLabel: false })], marks, PAGE)).toEqual([]);
  });

  it("artifact text with no bars near it (a page title, a section a producer tags artifact): no figure", () => {
    const runs = [run("Avantages sociaux", 50, 600), run("Salle de sport", 50, 560), run("Pilates le lundi", 50, 540)];
    // One decorative band beside the title: a single solid shape, which is no chart.
    // Failure value: one figure (the Canva welcome book, whose sections are tagged artifact, drawn as a picture).
    expect(findVectorFigures(runs, [bar(40, 590, 200, 25)], PAGE)).toEqual([]);
  });

  it("bars far from the artifact text do not confirm it: the two readings must cover the same place", () => {
    const runs = [run("Organigramme", 50, 600), run("We are passionate", 50, 570)];
    // Failure value: one figure made of a banner and an unrelated logo.
    expect(findVectorFigures(runs, [bar(500, 300, 20, 60), bar(530, 300, 20, 40)], PAGE)).toEqual([]);
  });

  it("ink near the artifact text that is no chart's (two rules framing a banner): the second reading refuses it", () => {
    const runs = [run("Organigramme", 50, 600), run("We are passionate", 50, 570)];
    // Failure value: one figure (reading 1 alone: artifact text with ink around it).
    expect(findVectorFigures(runs, [rule(40, 595, 300, 595), rule(40, 620, 300, 620)], PAGE)).toEqual([]);
  });

  it("a mark whose curve was lost inside the figure: no figure, rather than a chart without its curve", () => {
    const { runs, marks } = chart();
    const disc: FigureMark = {
      kind: "fill",
      xMin: 250,
      xMax: 270,
      yMin: 330,
      yMax: 350,
      color: "#000000",
      isCurved: true,
    };
    // Failure value: one figure drawn without its disc.
    expect(findVectorFigures(runs, [...marks, disc], PAGE)).toEqual([]);
  });

  it("a rotated run inside the figure: no figure, its angle is not known", () => {
    const { runs, marks } = chart();
    // Failure value: one figure with an axis title drawn level.
    expect(findVectorFigures([...runs, run("Millions", 145, 360, { isRotated: true })], marks, PAGE)).toEqual([]);
  });

  it("a picture inside the figure: no figure, a mixed drawing keeps today's path", () => {
    const { runs, marks } = chart();
    const photo: FigureMark = { kind: "image", xMin: 250, xMax: 280, yMin: 330, yMax: 360 };
    // Failure value: one figure that would drop the photo.
    expect(findVectorFigures(runs, [...marks, photo], PAGE)).toEqual([]);
  });

  it("a line chart: two oblique strokes confirm the artifact labels as well as bars do", () => {
    const runs = [run("Trend", 150, 460), run("2019", 160, 290), run("2020", 260, 290)];
    const marks = [rule(160, 320, 210, 400), rule(210, 400, 260, 350), rule(140, 305, 300, 305)];
    // Failure value: [] (a chart drawn only with lines, report 55 p15, missed).
    expect(findVectorFigures(runs, marks, PAGE)).toHaveLength(1);
  });
});

describe("findVectorFigures: bounded against a hostile page (review 10/12/2026)", () => {
  it("refuses a figure past MAX_FIGURE_POINTS points: its picture would weigh megabytes", async () => {
    const { MAX_FIGURE_POINTS } = await import("./vector-figures");
    const { runs, marks } = chart();
    const heavy = (mark: FigureMark): FigureMark => ({
      ...mark,
      shapes: [
        Array.from({ length: MAX_FIGURE_POINTS / 2 + 1 }, (_, i) => ({ x: mark.xMin, y: mark.yMin + i * 1e-4 })),
      ],
    });
    // Failure value: the chart drawn, holding every point.
    expect(findVectorFigures(runs, [heavy(marks[0]!), heavy(marks[1]!), marks[2]!], PAGE)).toEqual([]);
  });

  it("grows a chart's labels through 6 000 chained runs in a few milliseconds", () => {
    const { runs, marks } = chart();
    // A column of short runs 10 pt apart from the chart's foot down, listed farthest first: one label added per round.
    const chain = Array.from({ length: 6000 }, (_, i) => run("x", 160, 280 - (6000 - i) * 10, { isLabel: false }));
    // Failure value: one label added per round over every run, 18 million tests, more than a second.
    expect(fastestOf(() => findVectorFigures([...runs, ...chain], marks, PAGE))).toBeLessThan(250);
  });

  it("abstains on a page whose candidates would each group the same 1 900 marks again", () => {
    // Twelve label groups 40 pt apart under one band of 1 900 rules: each candidate's region holds them all.
    const labels = Array.from({ length: 12 }, (_, i) => run("v", 20 + i * 40, 290));
    const rules = Array.from({ length: 1900 }, (_, i) => rule(10, 295 + i * 0.01, 500, 295 + i * 0.01));
    expect(findVectorFigures(labels, rules, PAGE)).toEqual([]);
    // Failure value: twelve groupings of 1 900 marks, about a second.
    expect(fastestOf(() => findVectorFigures(labels, rules, PAGE))).toBeLessThan(300);
  });
});

describe("findVectorFigures: curved fills are drawn only when a family holds them (14/12/2026)", () => {
  /** A disc of radius `r` around (cx, cy), as the reader keeps it: 33 chords' points, `hasCurves`. */
  const disc = (cx: number, cy: number, r: number): FigureMark => ({
    kind: "fill",
    xMin: cx - r,
    xMax: cx + r,
    yMin: cy - r,
    yMax: cy + r,
    color: "#4472c4",
    hasCurves: true,
    shapes: [
      Array.from({ length: 33 }, (_, i) => ({
        x: cx + r * Math.cos((i * Math.PI) / 16),
        y: cy + r * Math.sin((i * Math.PI) / 16),
      })),
    ],
  });

  it("markers on the chart's lines: the figure is drawn, its discs with it", () => {
    const { runs, marks } = chart();
    const line = rule(170, 425, 230, 395);
    // Failure value: [] (the markers refused as a logo).
    const figures = findVectorFigures(runs, [...marks, line, disc(170, 425, 2.5), disc(230, 395, 2.5)], PAGE);
    expect(figures).toHaveLength(1);
    expect(figures[0]!.marks.filter((mark) => mark.hasCurves === true)).toHaveLength(2);
  });

  it("🔴 a curved fill no family holds refuses the figure, as before (a logo: one big disc off every stroke)", () => {
    const { runs, marks } = chart();
    // FAILS WITH (a fill's curves kept, no family): « expected [ { box: { xMin: 140, …(3) }, …(2) } ] to deeply equal
    // [] », the logo drawn into the chart.
    expect(findVectorFigures(runs, [...marks, disc(200, 360, 20)], PAGE)).toEqual([]);
  });

  it("🔴 a figure refused on its words costs no curved work: the page's other chart is kept (counter-review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected [] to deeply equal [ true ] (the discs' pairs, charged first, emptied the page).
    const { runs, marks } = chart();
    const shift = (r: FigureRun): FigureRun => ({ ...r, y: r.y - 215 });
    const lower = runs.map(shift);
    const lowerMarks = [bar(160, 90, 20, 120), bar(220, 90, 20, 90), rule(140, 90, 300, 90)];
    const frame = [
      rule(130, 285, 430, 285),
      rule(430, 285, 430, 560),
      rule(130, 560, 430, 560),
      rule(130, 285, 130, 560),
    ];
    // 2 100 discs in the upper chart's frame, and a rotated run: that figure is refused on the run, before any disc.
    const discs = Array.from({ length: 2100 }, (_, i) =>
      disc(330 + (i % 40) * 2.4, 300 + Math.floor(i / 40) * 2.1, 0.6),
    );
    const rotated = run("axis", 300, 470, { isRotated: true });
    const all = [...lowerMarks, ...marks, ...frame, ...discs];
    const figures = findVectorFigures([...lower, ...runs, rotated], all, PAGE);
    expect(figures.map((figure) => figure.box.yMax < 285)).toEqual([true]);
  });

  it("🔴 a frame full of curved fills far from the chart's ink: the figure is refused, in milliseconds (review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected 1060.6705999999995 to be less than 300 (every disc grouped with every other,
    // and measured against every stroke, twice).
    const { runs, marks } = chart();
    const frame = [
      rule(130, 280, 430, 280),
      rule(430, 280, 430, 520),
      rule(130, 520, 430, 520),
      rule(130, 280, 130, 520),
    ];
    // 4 400 small discs (a page's 40 000 shape points) and 8 000 short strokes in the frame's right part, out of the
    // candidate's reach.
    const discs = Array.from({ length: 4400 }, (_, i) =>
      disc(330 + (i % 40) * 2.4, 290 + Math.floor(i / 40) * 2.1, 0.6),
    );
    const strokes = Array.from({ length: 8000 }, (_, i) => rule(330, 290 + i * 0.028, 331, 290 + i * 0.028));
    const all = [...marks, ...frame, ...discs, ...strokes];
    expect(findVectorFigures(runs, all, PAGE)).toEqual([]);
    expect(fastestOf(() => findVectorFigures(runs, all, PAGE))).toBeLessThan(300);
  });
});

describe("findVectorFigures: a single line on its scale is a chart's ink (06 p63, 14/12/2026)", () => {
  /** A line chart of ONE segment: a title, a scale of five evenly spaced gridlines, its labels left of them. */
  const lineChart = (): { runs: FigureRun[]; marks: FigureMark[] } => ({
    runs: [
      run("Success Rate Trend", 150, 470),
      ...["0%", "25%", "50%", "75%", "100%"].map((text, i) => run(text, 100, 300 + 30 * i)),
      run("2021-22", 150, 280),
      run("2023-24", 250, 280),
    ],
    marks: [...[0, 1, 2, 3, 4].map((i) => rule(130, 303 + 30 * i, 300, 303 + 30 * i)), rule(160, 360, 260, 380)],
  });

  it("🔴 one oblique line over an evenly spaced scale, no text inside the scale: the figure is drawn", () => {
    const { runs, marks } = lineChart();
    // FAILS WITH: « expected [] to have a length of 1 », one oblique and no solid was no chart's ink.
    expect(findVectorFigures(runs, marks, PAGE)).toHaveLength(1);
  });

  it("a table's rules with a diagonal cell are no scale: text stands between the rules", () => {
    const { runs, marks } = lineChart();
    const cells = [run("Total", 200, 335), run("12", 200, 365)];
    // Failure value: one figure drawing the table's rows into a picture.
    expect(findVectorFigures([...runs, ...cells], marks, PAGE)).toEqual([]);
  });

  it("rules unevenly spaced are no scale", () => {
    const { runs } = lineChart();
    const marks = [...[0, 1, 2, 3, 4].map((i) => rule(130, 303 + 30 * i + i * i, 300, 303 + 30 * i + i * i))];
    // Failure value: one figure (any three rules and a slash would do).
    expect(findVectorFigures(runs, [...marks, rule(160, 360, 260, 380)], PAGE)).toEqual([]);
  });
});

describe("findVectorFigures: a figure's labels never grow through prose (19-pmogo p10, 14/12/2026)", () => {
  it("🔴 the paragraph right above a chart stays text, and the chart is drawn", () => {
    const { runs, marks } = chart();
    // The last line of a paragraph 6 pt above a value label, its first line above it: prose, no label.
    const paragraph = [
      run("Effectuer un contrôle du rendement", 250, 458, { isLabel: false, prose: "long" }),
      run("matière de conformité au SCT.", 250, 446, { isLabel: false, prose: "edge" }),
    ];
    const figures = findVectorFigures([...paragraph, ...runs], marks, PAGE);
    // FAILS WITH: « expected [] to have a length of 1 », the ink's labels grew into the paragraph, which refused it.
    expect(figures).toHaveLength(1);
    expect(figures[0]!.runs.map((r) => r.text)).not.toContain("matière de conformité au SCT.");
  });
});

describe("findVectorFigures: a chart's own closed frame bounds its labels (16/12/2026)", () => {
  const frame = [rule(70, 160, 530, 160), rule(530, 160, 530, 390), rule(70, 390, 530, 390), rule(70, 160, 70, 390)];
  /** Seven bars laid down in ONE fill, all from one axis (18-vie-privee p7, the « LPRP » chart). */
  const bars = (): FigureMark => {
    const lengths = [166, 110, 332, 332, 166, 221, 332];
    const shapes = lengths.map((length, at) => {
      const y = 198 + 19.4 * at;
      return [
        { x: 126 + length, y },
        { x: 126, y },
        { x: 126, y: y + 6.9 },
        { x: 126 + length, y: y + 6.9 },
      ];
    });
    return { kind: "fill", xMin: 126, xMax: 458, yMin: 198, yMax: 323, color: "#4f81bd", shapes };
  };
  const gridlines = [181, 236, 292, 347, 402, 458, 513].map((x) => rule(x, 192, x, 347));

  it("🔴 a framed bar chart laid down, the sentence right above its frame: the chart is drawn, the sentence stays", () => {
    const years = ["2014/2015", "2015/2016", "2016/2017", "2017/2018", "2018/2019", "2019/2020", "2020/2021"];
    const runs = [
      run("Le Commissariat a reçu six demandes présentées en vertu de la Loi", 72, 400, {
        isLabel: false,
        prose: "long",
      }),
      run("LPRP", 285, 365),
      run("0", 125, 178),
      run("7", 511, 178),
      // In the « table » our detector reads in the gridlines: not labels.
      ...years.map((year, at) => run(year, 77, 198 + 19.4 * at, { isLabel: false })),
    ];
    const figures = findVectorFigures(runs, [bars(), ...gridlines, ...frame], PAGE);
    // FAILS WITH (16/12/2026): AssertionError: expected [] to have a length of 1 but got +0 (the ink's labels grew into
    // the sentence above the frame; then the years, no labels, refused it: bars 6.9 pt high read as cells).
    expect(figures).toHaveLength(1);
    expect(figures[0]!.runs.map((r) => r.text)).toEqual(expect.arrayContaining(["LPRP", "2014/2015", "2020/2021"]));
    expect(figures[0]!.runs.map((r) => r.text)).not.toContain(runs[0]!.text);
  });

  it("🔴 a framed line chart: a crowded axis read as one long stretch and an axis title turned upright belong to it", () => {
    const lines = [rule(140, 300, 200, 320), rule(200, 320, 260, 310), rule(260, 310, 320, 340)];
    const runs = [
      run("Trends in accuracy", 150, 375),
      run("60%", 110, 300),
      run("100%", 105, 350),
      // Fourteen words on one line, the labels 0.3 em apart: prose by the stretch rule.
      run("Oct 14-", 140, 280, { isLabel: false, prose: "long" }),
      run("Oct 21-", 180, 280, { isLabel: false, prose: "long" }),
      run("Results (%)", 90, 290, { isLabel: false, isRotated: true, direction: { x: 0, y: 1 } }),
      run("Week", 300, 250),
    ];
    const own = [rule(80, 240, 360, 240), rule(360, 240, 360, 390), rule(80, 390, 360, 390), rule(80, 240, 80, 390)];
    const figures = findVectorFigures(runs, [...lines, rule(140, 300, 330, 300), ...own], PAGE);
    // FAILS WITH (16/12/2026): AssertionError: expected [] to have a length of 1 but got +0
    expect(figures).toHaveLength(1);
    expect(figures[0]!.runs.map((r) => r.text)).toEqual(expect.arrayContaining(["Oct 14-", "Results (%)"]));
  });

  it("🔴 a framed shaded table, rows of one fill sharing their left side but all as long, stays a table", () => {
    const shapes = [0, 1, 2].map((at) => [
      { x: 80, y: 200 + 30 * at },
      { x: 500, y: 200 + 30 * at },
      { x: 500, y: 214 + 30 * at },
      { x: 80, y: 214 + 30 * at },
    ]);
    const rows: FigureMark = { kind: "fill", xMin: 80, xMax: 500, yMin: 200, yMax: 274, color: "#dde4ee", shapes };
    const texts = [run("Indicateurs", 80, 395), run("Indicateur", 85, 204, { isLabel: false }), run("7 120", 300, 234)];
    // Failure value: one figure, the table drawn into a picture.
    expect(findVectorFigures(texts, [rows, ...frame], PAGE)).toEqual([]);
  });
});
