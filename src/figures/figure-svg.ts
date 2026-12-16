/**
 * A vector figure (`./vector-figures.ts`) drawn as ONE SVG, and its words in reading order (decided 08/12/2026: one
 * rendering per element, the figure is a picture; its words go in the picture's alternative text).
 *
 * The SVG: `viewBox` = the figure's box in points, widened by half its widest stroke, y turned down, numbers rounded to 0.01 pt (the same bytes twice).
 * Its marks and its words IN THE ORDER THE PAGE PAINTED THEM (15/12/2026: a chart's gridlines under its bars, a word a
 * later shape covers under it; before, every fill, then every stroke, then every word): a fill as one `<path>` holding
 * its subpaths under its rule (nonzero, or even-odd for `f*`: a ring keeps its hole, 14/12/2026), in its colour or its
 * gradient (a `<linearGradient>` before it); a stroke as one `<line>` in its colour, width and opacity (`CA`, §11.6.4.4; a fill's `ca` likewise) (15/12/2026: Word's chart
 * lines, blue and 2.25 pt, came out grey hairlines, 06 p63), round-capped so the segments of one line join; a picture as one `<image>` with its own pixels,
 * a PNG in a `data:` URL (05-libya's Word shapes and their shadows, 15/12/2026), placed by its matrix; a word as one
 * `<text>` per run at its baseline, in its own colour (black when it has none), its measured width held by
 * `textLength`. No font, script or external reference. An SVG with pictures in `data:` URLs renders in Confluence
 * (observed 15/12/2026 on the publisher's test page; PLATFORM-STATUS §50 of the publisher).
 *
 * Written limits: a stroke whose colour was not read (a space we do not convert) is drawn mid grey; the dashes, caps
 * and joins of a stroke are not read (every stroke is drawn solid, round-capped); the font is a
 * generic sans serif (widths held, shapes not); a clip is not applied inside the figure (a picture is drawn whole); a
 * picture whose pixels were not read is left out; a WHITE fill is no mark (`extractor/pdf-visible-marks.ts`), so what it
 * covers shows: 18-vie-privee p7's « LPRP » chart is drawn on yellow, the highlight Word paints under it before the chart's
 * white area (16/12/2026); a run turned in a chart's frame is drawn turned about its origin, its `textLength` its length
 * along its direction (16/12/2026). Pure.
 */
import type { Box, FigureMark, FigureRun, VectorFigure } from "./vector-figures";

/** A stroke whose colour was not read: mid grey, the line shown and its colour plainly not claimed. */
const STROKE_GREY = "#808080";
/** A stroke whose width was not given: the PDF's initial line width, 1 unit (§8.4.1, table 51). */
const DEFAULT_STROKE_WIDTH_PT = 1;
/** A fill whose colour was not read (a pattern we do not draw, a space we do not convert): light grey, the shape shown
 *  and its colour plainly not claimed. Black was drawn until 15/12/2026, and every Word shape of 05-libya came out a
 *  black block. */
const UNKNOWN_FILL_GREY = "#d9d9d9";
/** Two runs on one line: baselines closer than this share of the font size. */
const SAME_LINE_SHARE = 0.5;

const number = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
};
const escapeText = (text: string): string =>
  text
    // XML 1.0 holds no control character but tab, line feed and carriage return.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/gu, "")
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;");
const escapeAttribute = (text: string): string => escapeText(text).replace(/"/gu, "&quot;");
const isHexColour = (color: string): boolean => /^#[0-9a-f]{6}$/iu.test(color);

function shapePath(shape: readonly { x: number; y: number }[], box: Box): string {
  return (
    shape
      .map((point, index) => `${index === 0 ? "M" : "L"}${number(point.x - box.xMin)} ${number(box.yMax - point.y)}`)
      .join("") + "Z"
  );
}

/** A fill's gradient as an SVG `linearGradient` in the figure's own space: the PDF axis in pattern space, carried by a
 *  `gradientTransform` that is the pattern's matrix followed by the figure's (x less its left, y turned down from its
 *  top). Its stops as read; an SVG gradient pads past its ends as the read shading extends. */
function gradientElement(gradient: NonNullable<FigureMark["gradient"]>, id: string, box: Box): string | undefined {
  const stops = gradient.stops.filter((stop) => isHexColour(stop.color));
  if (stops.length < 2) return undefined;
  const { a, b, c, d, e, f } = gradient.matrix;
  const transform = [a, -b, c, -d, e - box.xMin, box.yMax - f].map(number).join(" ");
  const { from, to } = gradient;
  return (
    `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${number(from.x)}" y1="${number(from.y)}" x2="${number(to.x)}" y2="${number(to.y)}" gradientTransform="matrix(${transform})">` +
    stops.map((stop) => `<stop offset="${number(stop.offset)}" stop-color="${stop.color}"/>`).join("") +
    "</linearGradient>"
  );
}

/** A mark's partial opacity (§11.6.4.4: `ca` for a fill, `CA` for a stroke); nothing when opaque. */
const opacityAttribute = (paint: "fill" | "stroke", mark: FigureMark): string =>
  mark.opacity === undefined ? "" : ` ${paint}-opacity="${number(mark.opacity)}"`;

function markElements(mark: FigureMark, box: Box, id: string): string[] {
  // At opacity 0 a mark paints nothing (a chart's frame at `CA 0`, 06 p9): it bounded the figure, it is not drawn.
  if (mark.opacity === 0) return [];
  if (mark.kind === "fill" && mark.shapes !== undefined) {
    const shapes = mark.shapes.filter((shape) => shape.length >= 2);
    if (shapes.length === 0) return [];
    const gradient = mark.gradient === undefined ? undefined : gradientElement(mark.gradient, id, box);
    const colour = mark.color !== undefined && isHexColour(mark.color) ? mark.color : UNKNOWN_FILL_GREY;
    const fill = gradient === undefined ? colour : `url(#${id})`;
    // One path for all the fill's subpaths, under its own rule: a ring keeps its hole (§8.5.3.3).
    const rule = mark.isEvenOdd === true ? ' fill-rule="evenodd"' : "";
    return [
      ...(gradient === undefined ? [] : [gradient]),
      `<path d="${shapes.map((shape) => shapePath(shape, box)).join("")}" fill="${fill}"${rule}${opacityAttribute("fill", mark)}/>`,
    ];
  }
  if (mark.kind === "stroke" && mark.line !== undefined) {
    const { x1, y1, x2, y2 } = mark.line;
    const colour = mark.color !== undefined && isHexColour(mark.color) ? mark.color : STROKE_GREY;
    const width = mark.width ?? DEFAULT_STROKE_WIDTH_PT;
    // Width 0 is « the thinnest line the device can render » (§8.4.3.2): one pixel, whatever the picture's scale. So is a
    // width that rounds to 0, which SVG would not draw at all.
    const thickness =
      number(width) === "0" ? 'stroke-width="1" vector-effect="non-scaling-stroke"' : `stroke-width="${number(width)}"`;
    return [
      `<line x1="${number(x1 - box.xMin)}" y1="${number(box.yMax - y1)}" x2="${number(x2 - box.xMin)}" y2="${number(box.yMax - y2)}" stroke="${colour}" ${thickness} stroke-linecap="round"${opacityAttribute("stroke", mark)}/>`,
    ];
  }
  return [];
}

/** A colour this light or lighter (its luma, 0 black to 1 white) reads on a drawn fill only. Starting value to
 *  calibrate: the white labels of 06 p82 are 1, a series blue (#1f77b4) 0.41. */
const LIGHT_LUMA = 0.8;

const lumaOf = (hex: string): number =>
  (0.2126 * parseInt(hex.slice(1, 3), 16) +
    0.7152 * parseInt(hex.slice(3, 5), 16) +
    0.0722 * parseInt(hex.slice(5, 7), 16)) /
  255;

/** Whether a point lies inside a fill, all its subpaths read together under its own rule (§8.5.3.3): even-odd, or a
 *  winding that is not zero. A ring's hole is outside under either rule. */
function isInsideFill(x: number, y: number, fill: FigureMark): boolean {
  let winding = 0;
  let crossings = 0;
  for (const shape of fill.shapes ?? [])
    for (let i = 0, j = shape.length - 1; i < shape.length; j = i, i += 1) {
      const [a, b] = [shape[j]!, shape[i]!];
      if (a.y > y === b.y > y || x >= ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) continue;
      crossings += 1;
      winding += b.y > a.y ? 1 : -1;
    }
  return fill.isEvenOdd === true ? crossings % 2 === 1 : winding !== 0;
}

/** Whether the run's colour can be drawn: a dark one anywhere, a light one only on a shape the figure draws. White
 *  glyphs sheltered by a shape the figure does not draw (a band wider than the page's 0.9), or standing in the empty
 *  corner of a slice's box, would vanish on the picture's empty ground (review and counter-review of 14/12/2026). */
const isColourShown = (run: FigureRun, color: string, fills: readonly FigureMark[]): boolean => {
  if (lumaOf(color) < LIGHT_LUMA) return true;
  const x = run.x + run.width / 2;
  const y = run.y + 0.28 * run.fontSize;
  return fills.some((fill) => isInsideFill(x, y, fill));
};

function textElement(run: FigureRun, box: Box, fills: readonly FigureMark[]): string {
  const text = escapeText(run.text.trim());
  const bold = run.isBold === true ? ' font-weight="bold"' : "";
  const isColoured = run.color !== undefined && isHexColour(run.color) && isColourShown(run, run.color, fills);
  const fill = isColoured ? ` fill="${run.color}"` : "";
  const [x, y] = [number(run.x - box.xMin), number(box.yMax - run.y)];
  // A turned run turns about its origin; the picture's y axis points down, so its angle changes sign.
  const direction = run.isRotated ? run.direction : undefined;
  const turn =
    direction === undefined
      ? ""
      : ` transform="rotate(${number((-Math.atan2(direction.y, direction.x) * 180) / Math.PI)} ${x} ${y})"`;
  return `<text x="${x}" y="${y}" font-size="${number(run.fontSize)}" textLength="${number(run.width)}" lengthAdjust="spacingAndGlyphs"${turn}${bold}${fill}>${text}</text>`;
}

/** A picture's pixels as a `data:` URL (a PNG), asked of the page by resource name; `undefined` when not read. */
export type ImageHref = (name: string) => string | undefined;

/** An image mark drawn again with its own pixels: the unit square placed by its matrix (§8.9.4, its first row at the
 *  top), then turned into the figure's space. Without its pixels, nothing is drawn: the figure keeps its shapes. */
function imageElements(mark: FigureMark, box: Box, imageHref: ImageHref | undefined): string[] {
  if (mark.kind !== "image" || mark.name === undefined || mark.placement === undefined) return [];
  const href = imageHref?.(mark.name);
  if (href === undefined) return [];
  const { a, b, c, d, e, f } = mark.placement;
  const transform = [a, -b, -c, d, c + e - box.xMin, box.yMax - f - d].map(number).join(" ");
  return [
    `<image width="1" height="1" preserveAspectRatio="none" transform="matrix(${transform})" href="${escapeAttribute(href)}"/>`,
  ];
}

/** One element of the picture, at its place in the page's paint order (`paintedAt`); one the page did not date comes
 *  after those it did, in the order of before: fills, strokes, words. */
interface Painted {
  readonly at: number;
  readonly rank: number;
  readonly elements: readonly string[];
}

const UNDATED = Number.POSITIVE_INFINITY;

/** The figure as one SVG document. `imageHref` gives the pixels of its pictures, if it holds any. */
export function figureSvg(figure: VectorFigure, imageHref?: ImageHref): string {
  // A stroke paints half its width on each side of its path (§8.5.3.2): the picture reaches past the figure's box by
  // half its widest stroke, or a frame on the box's edge loses its outer half (06 p63, 15/12/2026: the right side of a
  // chart's 0.75 pt frame vanished in Confluence).
  // A stroke at opacity 0 paints nothing, so it widens nothing (`markElements` does not draw it). A width past the
  // figure's own size is no frame a page means: it is clamped there, and the picture grows at most by that size.
  const size = Math.max(figure.box.xMax - figure.box.xMin, figure.box.yMax - figure.box.yMin);
  const pad = Math.max(
    0,
    ...figure.marks.map((mark) =>
      mark.kind === "stroke" && mark.opacity !== 0 ? Math.min(mark.width ?? 0, size) / 2 : 0,
    ),
  );
  const box = {
    xMin: figure.box.xMin - pad,
    xMax: figure.box.xMax + pad,
    yMin: figure.box.yMin - pad,
    yMax: figure.box.yMax + pad,
  };
  const width = number(box.xMax - box.xMin);
  const height = number(box.yMax - box.yMin);
  const marks = [
    ...figure.marks.filter((mark) => mark.kind === "fill"),
    ...figure.marks.filter((mark) => mark.kind === "stroke"),
    ...figure.marks.filter((mark) => mark.kind === "image"),
  ];
  const drawnFills = figure.marks.filter((mark) => mark.kind === "fill" && mark.shapes !== undefined);
  const painted: Painted[] = [
    ...marks.map((mark, index) => ({
      at: mark.paintedAt ?? UNDATED,
      rank: index,
      elements: [...markElements(mark, box, `g${String(index)}`), ...imageElements(mark, box, imageHref)],
    })),
    ...figure.runs
      .filter((run) => run.text.trim() !== "")
      .map((run, index) => ({
        at: run.paintedAt ?? UNDATED,
        rank: marks.length + index,
        elements: [textElement(run, box, drawnFills)],
      })),
  ].sort((a, b) => a.at - b.at || a.rank - b.rank);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="${escapeAttribute("Arial, Helvetica, sans-serif")}">`,
    ...painted.flatMap((item) => item.elements),
    "</svg>",
  ].join("");
}

/** Two runs of a line closer than this share of the font size touch: no space between them (a bracket and its word,
 *  « million » and its « s », 0.01 to 0.04 pt apart on 17 p6). Starting value to calibrate: a space is about 0.25 em. */
const TOUCH_SHARE = 0.1;

/** A line's runs left to right, glued where they touch, one space where they stand apart. */
const lineText = (line: readonly FigureRun[]): string =>
  [...line]
    .sort((a, b) => a.x - b.x)
    .reduce((text, run, at, sorted) => {
      const before = sorted[at - 1];
      const touches =
        before !== undefined &&
        run.x - (before.x + before.width) < TOUCH_SHARE * run.fontSize &&
        !/\s$/u.test(before.text) &&
        !/^\s/u.test(run.text);
      return at === 0 ? run.text.trim() : `${text}${touches ? "" : " "}${run.text.trim()}`;
    }, "");

/** The figure's words in reading order: lines top to bottom, runs left to right on a line (`lineText`); charts side by
 *  side in their own frames read one after the other. */
export function figureWords(figure: VectorFigure): string {
  const frames = figure.frames ?? [];
  if (frames.length < 2) return linesWords(figure.runs);
  // Charts side by side, each in its frame (06 p38): one chart's words, then the next; the words of no frame last.
  const ordered = [...frames].sort((a, b) =>
    a.yMin >= b.yMax || b.yMin >= a.yMax ? b.yMax - a.yMax : a.xMin - b.xMin,
  );
  const frameOf = (run: FigureRun): number =>
    ordered.findIndex((frame) => {
      const x = run.x + run.width / 2;
      return x >= frame.xMin && x <= frame.xMax && run.y >= frame.yMin && run.y <= frame.yMax;
    });
  const groups = [
    ...ordered.map((_, at) => figure.runs.filter((run) => frameOf(run) === at)),
    figure.runs.filter((run) => frameOf(run) === -1),
  ];
  return groups
    .map(linesWords)
    .filter((words) => words !== "")
    .join(" ");
}

/** Runs read as lines top to bottom, runs left to right on a line (`lineText`). */
function linesWords(all: readonly FigureRun[]): string {
  const runs = all.filter((run) => run.text.trim() !== "").sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: FigureRun[][] = [];
  for (const run of runs) {
    const line = lines[lines.length - 1];
    if (line !== undefined && Math.abs(line[0]!.y - run.y) < SAME_LINE_SHARE * run.fontSize) line.push(run);
    else lines.push([run]);
  }
  return lines.map(lineText).join(" ");
}
