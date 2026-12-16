/** A vector figure drawn as one SVG, and its words in reading order. Synthetic boxes only. */
import { describe, expect, it } from "vitest";

import { figureSvg, figureWords } from "./figure-svg";
import type { VectorFigure } from "./vector-figures";

const figure = (): VectorFigure => ({
  box: { xMin: 100, xMax: 300, yMin: 200, yMax: 400 },
  runs: [
    { text: "2020", x: 210, y: 210, width: 20, fontSize: 10, isLabel: true, isRotated: false },
    {
      text: "Title & <more>",
      x: 120,
      y: 380,
      width: 80,
      fontSize: 12,
      isLabel: true,
      isRotated: false,
      isBold: true,
    },
    { text: "2019", x: 150, y: 210.4, width: 20, fontSize: 10, isLabel: true, isRotated: false },
  ],
  marks: [
    {
      kind: "fill",
      xMin: 150,
      xMax: 170,
      yMin: 220,
      yMax: 300,
      color: "#336699",
      shapes: [
        [
          { x: 150, y: 220 },
          { x: 170, y: 220 },
          { x: 170, y: 300 },
          { x: 150, y: 300 },
        ],
      ],
    },
    { kind: "stroke", xMin: 120, xMax: 280, yMin: 220, yMax: 220, line: { x1: 120, y1: 220, x2: 280, y2: 220 } },
  ],
});

describe("figureSvg", () => {
  it("draws the fills in their colour, the strokes, then the words, y turned down, in points", () => {
    const svg = figureSvg(figure());
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"')).toBe(true);
    // Failure value: the bar as its box only, or upside down (y kept as in the PDF).
    expect(svg).toContain('<path d="M50 180L70 180L70 100L50 100Z" fill="#336699"/>');
    expect(svg).toContain('<line x1="20" y1="180" x2="180" y2="180"');
    expect(svg).toContain('font-weight="bold"');
    expect(svg.indexOf("<path")).toBeLessThan(svg.indexOf("<text"));
  });

  it("draws a fill of an unknown colour light grey, never black (05-libya's Word shapes, black blocks until 15/12/2026)", () => {
    const base = figure();
    const { color: _colour, ...unknown } = base.marks[0]!;
    // Failure value: fill="#000000", every shape of the figure a black block.
    expect(figureSvg({ ...base, marks: [unknown] })).toContain('fill="#d9d9d9"');
  });

  it("🔴 draws a stroke in its colour and its width; one not read in mid grey (06 p63: a blue line a grey hairline until 15/12/2026)", () => {
    const base = figure();
    const line = { x1: 120, y1: 220, x2: 280, y2: 220 };
    const stroke = { kind: "stroke" as const, xMin: 120, xMax: 280, yMin: 220, yMax: 220, line };
    // Failure value: stroke="#808080" stroke-width="0.75" whatever the page painted.
    expect(figureSvg({ ...base, marks: [{ ...stroke, color: "#4472c4", width: 2.25 }] })).toContain(
      'stroke="#4472c4" stroke-width="2.25"',
    );
    expect(figureSvg({ ...base, marks: [stroke] })).toContain('stroke="#808080"');
  });

  it("🔴 widens the picture by half its widest VISIBLE stroke, a width past the figure's own size clamped to it", () => {
    const base = figure();
    const line = { x1: 120, y1: 220, x2: 280, y2: 220 };
    const stroke = { kind: "stroke" as const, xMin: 120, xMax: 280, yMin: 220, yMax: 220, line };
    // A 2 pt stroke: 1 pt each side (06 p63).
    expect(figureSvg({ ...base, marks: [{ ...stroke, width: 2 }] })).toContain('viewBox="0 0 202 202"');
    // FAILED WITH (before the fix): viewBox="0 0 220 220" — a stroke at opacity 0 paints nothing, it widens nothing.
    expect(figureSvg({ ...base, marks: [{ ...stroke, width: 20, opacity: 0 }] })).toContain('viewBox="0 0 200 200"');
    // FAILED WITH (before the fix): viewBox="0 0 1000200 1000200" — a stroke a million points wide, clamped to the
    // figure's size (200 pt), widens it by 100 pt each side.
    expect(figureSvg({ ...base, marks: [{ ...stroke, width: 1_000_000 }] })).toContain('viewBox="0 0 400 400"');
  });

  it("draws a stroke and a fill at their partial opacity, none written at full opacity (ISO 32000-2 §11.6.4.4)", () => {
    const base = figure();
    const line = { x1: 120, y1: 220, x2: 280, y2: 220 };
    const stroke = { kind: "stroke" as const, xMin: 120, xMax: 280, yMin: 220, yMax: 220, line, opacity: 0.5 };
    // Failure value: no stroke-opacity, the transparent stroke drawn solid.
    expect(figureSvg({ ...base, marks: [stroke] })).toContain('stroke-opacity="0.5"');
    expect(figureSvg({ ...base, marks: [{ ...base.marks[0]!, opacity: 0.25 }] })).toContain('fill-opacity="0.25"');
    expect(figureSvg(base)).not.toContain("opacity");
    // At opacity 0, nothing is drawn (06 p9, the donut's frame). Failure value: a <line> at stroke-opacity 0.
    expect(figureSvg({ ...base, marks: [{ ...stroke, opacity: 0 }] })).not.toContain("<line");
  });

  it("draws a gradient fill through a linearGradient carried by the pattern's matrix and the figure's", () => {
    const base = figure();
    const { color: _colour, ...bar } = base.marks[0]!;
    const gradient = {
      from: { x: 0, y: 0 },
      to: { x: 0, y: 80 },
      matrix: { a: 1, b: 0, c: 0, d: 1, e: 150, f: 220 },
      stops: [
        { offset: 0, color: "#e5eeff" },
        { offset: 0.5, color: "#a3c4ff" },
        { offset: 1, color: "#e5eeff" },
      ],
    };
    const svg = figureSvg({ ...base, marks: [{ ...bar, gradient }] });
    // The axis from y 220 to 300 on the page: SVG y 180 down to 100, x 50 (the bar's left).
    expect(svg).toContain(
      '<linearGradient id="g0" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="80" gradientTransform="matrix(1 0 0 -1 50 180)">',
    );
    expect(svg).toContain('<stop offset="0.5" stop-color="#a3c4ff"/>');
    expect(svg).toContain('fill="url(#g0)"');
    expect(svg.indexOf("<linearGradient")).toBeLessThan(svg.indexOf("<path"));
  });

  it("draws marks and words in the order the page painted them: a word painted before a shape lies under it", () => {
    const base = figure();
    const [bar, rule] = base.marks;
    const [word] = base.runs;
    const svg = figureSvg({
      ...base,
      runs: [{ ...word!, paintedAt: 1 }],
      marks: [
        { ...rule!, paintedAt: 0 },
        { ...bar!, paintedAt: 2 },
      ],
    });
    // Failure value: fills, then strokes, then words (the rule over the bar, the word on top).
    expect(svg.indexOf("<line")).toBeLessThan(svg.indexOf("<text"));
    expect(svg.indexOf("<text")).toBeLessThan(svg.indexOf("<path"));
  });

  it("draws a picture with its own pixels, placed by its matrix, its first row at the top", () => {
    const base = figure();
    const picture = {
      kind: "image" as const,
      xMin: 150,
      xMax: 250,
      yMin: 300,
      yMax: 340,
      name: "Im1",
      placement: { a: 100, b: 0, c: 0, d: 40, e: 150, f: 300 },
    };
    const href = (name: string) => (name === "Im1" ? "data:image/png;base64,AAAA" : undefined);
    const svg = figureSvg({ ...base, marks: [picture] }, href);
    // The unit square from page x 150..250, y 300..340: in the figure, x 50..150, y 60..100.
    expect(svg).toContain(
      '<image width="1" height="1" preserveAspectRatio="none" transform="matrix(100 0 0 40 50 60)" href="data:image/png;base64,AAAA"/>',
    );
    // Without its pixels, no picture: the figure keeps its other marks.
    expect(figureSvg({ ...base, marks: [picture] })).not.toContain("<image");
  });

  it("escapes the words: a label is text, never markup", () => {
    // Failure value: a raw « <more> » that breaks the picture.
    expect(figureSvg(figure())).toContain(">Title &amp; &lt;more&gt;</text>");
  });

  it("is the same bytes twice: nothing random, numbers rounded", () => {
    expect(figureSvg(figure())).toBe(figureSvg(figure()));
    // Failure value: 10.400000000000006 written as is.
    expect(figureSvg({ ...figure(), box: { xMin: 0.1 + 0.2, xMax: 300, yMin: 200, yMax: 400 } })).toContain(
      'viewBox="0 0 299.7 200"',
    );
  });

  it("🔴 a fill with a hole keeps it: its subpaths in one path, under its own rule (a ring, 14/12/2026)", () => {
    const square = (x: number, y: number, side: number) => [
      { x, y },
      { x: x + side, y },
      { x: x + side, y: y + side },
      { x, y: y + side },
    ];
    const ring = (isEvenOdd: boolean) => ({
      ...figure(),
      marks: [
        {
          kind: "fill" as const,
          xMin: 150,
          xMax: 250,
          yMin: 250,
          yMax: 350,
          color: "#a31984",
          shapes: [square(150, 250, 100), square(175, 275, 50)],
          ...(isEvenOdd ? { isEvenOdd: true as const } : {}),
        },
      ],
    });
    // FAILS WITH: « expected '<svg xmlns="http://www.w3.org/2000/sv…' to contain '<path d="M50 150L150 150L150 50L50 50…' »:
    // two <path> elements, the hole painted over in the ring's colour.
    expect(figureSvg(ring(true))).toContain(
      '<path d="M50 150L150 150L150 50L50 50ZM75 125L125 125L125 75L75 75Z" fill="#a31984" fill-rule="evenodd"/>',
    );
    // The nonzero rule (`f`) is SVG's own: a hole drawn the other way round stays a hole.
    expect(figureSvg(ring(false))).toContain(
      '<path d="M50 150L150 150L150 50L50 50ZM75 125L125 125L125 75L75 75Z" fill="#a31984"/>',
    );
  });

  it("🔴 a label keeps its own colour: white on a slice stays white (06 p82, 14/12/2026)", () => {
    const white = figure();
    white.runs[0] = { ...white.runs[0]!, x: 150, y: 250, color: "#ffffff" };
    const svg = figureSvg(white);
    // FAILS WITH: « expected '<svg xmlns="http://www.w3.org/2000/sv…' to contain 'lengthAdjust="spacingAndGlyphs" fill=…' »:
    // the label drawn black on its slice.
    expect(svg).toContain('lengthAdjust="spacingAndGlyphs" fill="#ffffff">2020</text>');
    // A label without a colour is black, the SVG's own: no attribute.
    expect(svg).toContain('lengthAdjust="spacingAndGlyphs">2019</text>');
  });

  it("🔴 a white label off every drawn fill is black: it would vanish on the picture's empty ground (review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected '<svg xmlns="http://www.w3.org/2000/sv…' to contain
    // 'lengthAdjust="spacingAndGlyphs">2020<…' (drawn white on nothing).
    const white = figure();
    white.runs[0] = { ...white.runs[0]!, color: "#ffffff" };
    expect(figureSvg(white)).toContain('lengthAdjust="spacingAndGlyphs">2020</text>');
  });

  it("🔴 a dark label keeps its colour off a fill: a legend's series name stays blue (counter-review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected '<svg xmlns="http://www.w3.org/2000/sv…' to contain 'fill="#1f77b4">2020</text>'
    // (every colour off a fill dropped).
    const blue = figure();
    blue.runs[0] = { ...blue.runs[0]!, color: "#1f77b4" };
    expect(figureSvg(blue)).toContain('fill="#1f77b4">2020</text>');
  });

  it("🔴 a white label in a fill's box but off its shape is black: the empty corner of a slice (counter-review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected '<svg xmlns="http://www.w3.org/2000/sv…' to contain
    // 'lengthAdjust="spacingAndGlyphs">2020<…' (the fill's box, not its shape, was read).
    const corner = figure();
    // A triangle in the bar's box: its lower right corner is empty.
    corner.marks[0] = {
      ...corner.marks[0]!,
      shapes: [
        [
          { x: 150, y: 220 },
          { x: 150, y: 300 },
          { x: 170, y: 300 },
        ],
      ],
    };
    corner.runs[0] = { ...corner.runs[0]!, x: 164, y: 222, width: 4, color: "#ffffff" };
    expect(figureSvg(corner)).toContain('lengthAdjust="spacingAndGlyphs">2020</text>');
  });

  it("🔴 a white label in a ring's hole is black: the hole is empty ground (third review 14/12/2026)", () => {
    // FAILS WITH: AssertionError: expected '<svg xmlns="http://www.w3.org/2000/sv…' to contain
    // 'lengthAdjust="spacingAndGlyphs">2020<…' (each subpath read alone: the hole is inside the outer one).
    const square = (x0: number, y0: number, side: number) => [
      { x: x0, y: y0 },
      { x: x0 + side, y: y0 },
      { x: x0 + side, y: y0 + side },
      { x: x0, y: y0 + side },
    ];
    const ring = figure();
    ring.marks[0] = {
      ...ring.marks[0]!,
      xMin: 120,
      xMax: 200,
      yMin: 220,
      yMax: 300,
      isEvenOdd: true,
      shapes: [square(120, 220, 80), square(140, 240, 40)],
    };
    ring.runs[0] = { ...ring.runs[0]!, x: 150, y: 255, width: 20, color: "#ffffff" };
    expect(figureSvg(ring)).toContain('lengthAdjust="spacingAndGlyphs">2020</text>');
    // On the ring itself, it stays white.
    ring.runs[0] = { ...ring.runs[0], x: 122, y: 255, width: 10 };
    expect(figureSvg(ring)).toContain('fill="#ffffff">2020</text>');
  });

  it("drops the characters an SVG cannot hold (controls)", () => {
    const withControl = figure();
    withControl.runs[0] = { ...withControl.runs[0]!, text: "20\u000120" };
    // Failure value: an unreadable picture (a control character is not allowed in XML 1.0).
    expect(figureSvg(withControl)).toContain(">2020</text>");
  });
});

describe("figureWords", () => {
  it("reads the words top to bottom, then left to right on a line", () => {
    // Failure value: « 2020 2019 » (the page's drawing order).
    expect(figureWords(figure())).toBe("Title & <more> 2019 2020");
  });

  it("glues runs that touch on a line, spaces runs set apart (17 p6, 09/12/2026)", () => {
    // Failure value: « ( en millions $ ) », one space between every run.
    const at = (text: string, x: number, width: number) => ({
      text,
      x,
      y: 376,
      width,
      fontSize: 11,
      isLabel: true,
      isRotated: false,
    });
    const runs = [at("(", 150, 3.7), at("en millions $", 153.71, 62), at(")", 215.75, 3.7), at("2024", 260, 20)];
    expect(figureWords({ ...figure(), runs })).toBe("(en millions $) 2024");
    // A run ending in its own space touches the next one by its width: the space it carries stays.
    expect(figureWords({ ...figure(), runs: [at("Very ", 100, 28), at("Likely", 128, 30)] })).toBe("Very Likely");
  });

  it("🔴 two framed charts side by side: each chart's words in turn, never line by line across both (06 p38, 14/12/2026)", () => {
    const at = (text: string, x: number, y: number) => ({
      text,
      x,
      y,
      width: 20,
      fontSize: 10,
      isLabel: true,
      isRotated: false,
    });
    const runs = [at("Left", 120, 380), at("Right", 220, 380), at("700", 120, 360), at("1000", 220, 360)];
    const left = { xMin: 100, xMax: 200, yMin: 200, yMax: 400 };
    const right = { xMin: 200, xMax: 300, yMin: 200, yMax: 400 };
    const twoCharts = { ...figure(), runs, frames: [right, left] };
    // FAILS WITH: « expected 'Left Right 700 1000' to be 'Left 700 Right 1000' », the two charts' lines interleaved.
    expect(figureWords(twoCharts)).toBe("Left 700 Right 1000");
    // One frame, or none: the lines of the whole figure, as before.
    expect(figureWords({ ...twoCharts, frames: [left] })).toBe("Left Right 700 1000");
  });
});

describe("a turned run is drawn turned (16/12/2026, 16-exactitude p6's axis title)", () => {
  it("rotates its text about its origin, reading upward", () => {
    const turned = {
      ...figure(),
      runs: [
        {
          text: "Results (%)",
          x: 110,
          y: 250,
          width: 60,
          fontSize: 10,
          isLabel: false,
          isRotated: true,
          direction: { x: 0, y: 1 },
        },
      ],
    };
    // FAILS WITH (16/12/2026): AssertionError: expected '<svg xmlns="http://www.w3.org/2000/sv…' to contain
    // 'transform="rotate(-90 10 150)"'
    // Failure value: the title drawn level, across the plot.
    expect(figureSvg(turned)).toContain('transform="rotate(-90 10 150)"');
  });
});
