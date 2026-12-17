/** What makes a closed box a DRAWN frame (`paintBoxes`), the stacked parts of one Word paragraph border joined
 *  (`drawnFramesOf`), and the blocks of a segment with its framed block (`withDrawnFrames`). */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import { drawnFramesOf, marksNear, paintBoxes, withDrawnFrames, type PaintMark } from "./pdf-drawn-frames";
import type { PdfTextRun } from "../extractor/pdf-source";

const box = (left: number, bottom: number, right: number, top: number) => ({ left, bottom, right, top });
const fill = (xMin: number, yMin: number, xMax: number, yMax: number, color = "#dbebff"): PaintMark => ({
  kind: "fill",
  color,
  xMin,
  yMin,
  xMax,
  yMax,
});
const run = (text: string, x: number, y: number): PdfTextRun =>
  ({ text, x, y, width: 40, height: 10, fontSize: 10 }) as unknown as PdfTextRun;
const toBlocks = (segment: PdfTextRun[][]): IRBlock[] =>
  segment.map((line) => ({ kind: "paragraph", inlines: [{ text: line.map((r) => r.text).join(" ") }] }));

describe("paintBoxes", () => {
  it("marks a box shaded when one visible fill covers it edge to edge", () => {
    // FAILS WITH (17/12/2026): Error: Cannot find module './pdf-drawn-frames' imported from …/pdf-drawn-frames.test.ts
    // — the module did not exist; nothing told a drawn box from a closed rectangle the strokes happen to make.
    const [shaded] = paintBoxes([box(62, 572, 532, 650)], [fill(62, 572, 532, 650)]);
    expect(shaded?.drawn?.shade).toBe("#dbebff");
  });

  it("marks the inked edges of a bordered box, and nothing for a box no visible mark draws", () => {
    const thin = [fill(50, 600, 51, 700), fill(299, 600, 300, 700), fill(50, 699, 300, 700), fill(50, 600, 300, 601)];
    const [bordered, bare] = paintBoxes([box(50, 600, 300, 700), box(50, 100, 300, 200)], thin);
    expect(bordered?.drawn).toEqual({ edges: { left: true, right: true, top: true, bottom: true } });
    expect(bare?.drawn).toBeUndefined();
  });
});

describe("the marks near a position far off the page", () => {
  /** A map that counts its lookups and stops a runaway walk instead of hanging the worker. */
  const countingMap = (): Map<number, PaintMark[]> & { lookups: number } => {
    const map = new Map<number, PaintMark[]>() as Map<number, PaintMark[]> & { lookups: number };
    map.lookups = 0;
    const get = map.get.bind(map);
    map.get = (key: number) => {
      map.lookups += 1;
      if (map.lookups > 1000) throw new Error(`runaway walk: ${map.lookups} lookups`);
      return get(key);
    };
    return map;
  };

  it("looks up five whole points at most, even at 1e16 where adding one to a key changes nothing", () => {
    // FAILS WITH (17/12/2026): Error: runaway walk: 1001 lookups — at 1e16, `key += 1` leaves the key unchanged, the walk
    // never ends (a hang in production: a rectangle edge at 1e16 or a huge `cm` hangs the page).
    const map = countingMap();
    expect(marksNear(map, 1e16)).toEqual([]);
    expect(map.lookups).toBeLessThanOrEqual(5);
  });

  it("looks up nothing at an infinite or undefined position", () => {
    // FAILS WITH (17/12/2026): Error: runaway walk: 1001 lookups — `Math.round(Infinity + 2)` is Infinity, the walk never
    // ends.
    for (const at of [Infinity, -Infinity, Number.NaN]) {
      const map = countingMap();
      expect(marksNear(map, at)).toEqual([]);
      expect(map.lookups).toBe(0);
    }
  });

  it("paints a box whose edges stand at 1e16 or at Infinity, and returns", { timeout: 5000 }, () => {
    // FAILS WITH (17/12/2026): Error: [vitest-pool]: Worker forks emitted error. Caused by: Error: Worker exited
    // unexpectedly with exit code 143 during started state — a synchronous loop: vitest's own timeout cannot fire inside
    // it, the worker was killed from outside.
    const boxes = [box(1e16, 0, 1e16 + 4, 10), box(0, 0, Infinity, 10)];
    expect(paintBoxes(boxes, [fill(500, 500, 501, 510)]).map((painted) => painted.drawn)).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe("a frame around a picture", () => {
  it("frames no block: the box holds a figure and its labels (55-PA p15, a pie chart in a bordered box)", () => {
    const lines = [[run("before", 70, 700)], [run("title", 70, 630)], [run("991", 70, 610)]];
    const picture: PaintMark = { kind: "image", xMin: 100, yMin: 560, xMax: 400, yMax: 640 };
    const framed = paintBoxes([box(62, 550, 532, 650)], [fill(62, 550, 532, 650), picture]);
    // FAILS WITH (17/12/2026): AssertionError: expected [ { kind: 'paragraph', …(1) }, …(1) ] to deeply equal
    // [ { kind: 'paragraph', …(1) }, …(2) ] — the chart's labels became a framed table (55-PA p15: two, around its
    // picture).
    expect(withDrawnFrames(toBlocks, { frames: framed })(lines)).toEqual(toBlocks(lines));
  });
});

describe("drawnFramesOf", () => {
  it("joins the stacked parts of one border (sides inked, no rule between them) into one frame", () => {
    // Four parts of a Word paragraph border: top edge on the first, bottom edge on the last, sides on all.
    const parts = [
      box(51, 659.5, 544, 692),
      box(51, 642, 544, 659.5),
      box(51, 613.6, 544, 642),
      box(51, 592, 544, 613.6),
    ];
    const marks = [
      ...parts.flatMap((p) => [
        fill(50.4, p.bottom, 51.4, p.top, "#8f23b3"),
        fill(544, p.bottom, 545, p.top, "#8f23b3"),
      ]),
      fill(51, 691.5, 544, 692.5, "#8f23b3"),
      fill(51, 591.5, 544, 592.5, "#8f23b3"),
    ];
    const frames = drawnFramesOf(paintBoxes(parts, marks));
    expect(frames.map((frame) => [frame.box.bottom, frame.box.top, frame.inkedEdges])).toEqual([[592, 692, 4]]);
  });

  it("keeps apart the rows of a one-column table: an inked rule between two boxes is a row line", () => {
    const rows = [box(50, 650, 300, 700), box(50, 600, 300, 650)];
    const marks = [
      fill(49.5, 600, 50.5, 700),
      fill(299.5, 600, 300.5, 700),
      fill(50, 699.5, 300, 700.5),
      fill(50, 649.5, 300, 650.5),
      fill(50, 599.5, 300, 600.5),
    ];
    expect(drawnFramesOf(paintBoxes(rows, marks))).toHaveLength(2);
  });

  it("says a box with another box against its side is beside another box (a grid's cell)", () => {
    const cells = [box(50, 600, 150, 700), box(150, 600, 300, 700)];
    const marks = [fill(50, 600, 150, 700, "#eeeeee"), fill(150, 600, 300, 700, "#dddddd")];
    expect(drawnFramesOf(paintBoxes(cells, marks)).map((frame) => frame.besideAnotherBox)).toEqual([true, true]);
  });
});

describe("withDrawnFrames", () => {
  const lines = [[run("before", 70, 700)], [run("title", 70, 630)], [run("one", 70, 610)], [run("after", 70, 540)]];
  const shaded = paintBoxes([box(62, 590, 532, 650)], [fill(62, 590, 532, 650)]);

  it("publishes the lines of a drawn frame as one framed one-cell table at their place", () => {
    const blocks = withDrawnFrames(toBlocks, { frames: shaded })(lines);
    expect(blocks.map((block) => block.kind)).toEqual(["paragraph", "table", "paragraph"]);
    expect(blocks[1]).toMatchObject({ framed: true, rows: [{ cells: [{ blocks: toBlocks(lines.slice(1, 3)) }] }] });
  });

  it("leaves a frame of one line in the flow, and frames nothing when the page reads its frames flat", () => {
    const one = paintBoxes([box(62, 625, 532, 650)], [fill(62, 625, 532, 650)]);
    expect(withDrawnFrames(toBlocks, { frames: one })(lines)).toEqual(toBlocks(lines));
    expect(withDrawnFrames(toBlocks, { framed: "flat", frames: shaded })(lines)).toEqual(toBlocks(lines));
  });
});
