/** The column zones as a tree (`./pdf-zone-tree.ts`) and their reading (`reading/pdf-bands.ts#readingZones`). The column lines
 *  of the newspaper `sd-2479793` p1 (06/12/2026, measured): the sidebar's line x = 199 from 69 to 834; in the article, two
 *  gutters that step under the photo's caption, 315 (207-482) then 359 (74-226), and 552 (217-482) then 511 (74-236).
 *  The owner's drawing: the sidebar read whole, then the article's title, then its three columns. */
import { describe, expect, it } from "vitest";

import { readingZones } from "../reading";
import type { PositionedItem } from "../model";
import { declaredZones } from "./pdf-page-columns";

const NEWSPAPER = [
  { x: 199, top: 834, bottom: 69 },
  { x: 315, top: 482, bottom: 207 },
  { x: 359, top: 226, bottom: 74 },
  { x: 511, top: 236, bottom: 74 },
  { x: 552, top: 482, bottom: 217 },
];

const item = (text: string, x: number, y: number, width = 60): PositionedItem => ({ text, x, y, width, fontSize: 9 });

describe("declaredZones: a tree, not slices across the page", () => {
  it("the sidebar's line holds the article's lines: one zone cut at 199, the article's zones inside its right cell", () => {
    const zones = declaredZones(NEWSPAPER);
    // Failure value: four slices across the whole page, the sidebar cut at 482, 236, 226 and 217.
    expect(zones.map((zone) => [zone.top, zone.bottom, zone.cuts])).toEqual([[834, 69, [199]]]);
    const inner = zones[0]!.inner?.[1];
    expect(inner?.map((zone) => [zone.top, zone.bottom, zone.cuts.length])).toEqual([[482, 74, 2]]);
  });

  it("a gutter that steps is one cut: 315 above the step, 359 below it", () => {
    const article = declaredZones(NEWSPAPER)[0]!.inner![1]![0]!;
    expect(article.steps?.[0]?.map((step) => step.x)).toEqual([315, 359]);
    expect(article.steps?.[1]?.map((step) => step.x)).toEqual([552, 511]);
  });

  it("a long line whose two sides share their rows holds nothing: a form's labels and values stay slices (invoice 15)", () => {
    const invoice = [
      { x: 258, top: 791, bottom: 416 },
      { x: 378, top: 702, bottom: 416 },
      { x: 473, top: 702, bottom: 416 },
    ];
    // Failure value: one zone cut at 258, the price columns inside its right cell (the labels read apart from their values).
    expect(declaredZones(invoice, (x) => x === 258)).toEqual([
      { top: 791, bottom: 702, cuts: [258] },
      { top: 702, bottom: 416, cuts: [258, 378, 473] },
    ]);
  });

  it("lines side by side, none holding the others, stay the slices they were", () => {
    const zones = declaredZones([
      { x: 100, top: 700, bottom: 300 },
      { x: 300, top: 700, bottom: 300 },
    ]);
    expect(zones).toEqual([{ top: 700, bottom: 300, cuts: [100, 300] }]);
  });
});

describe("readingZones on the tree: the owner's reading order", () => {
  it("the sidebar whole on the left, the article's title over its left, middle and right columns, each across its step", () => {
    const page = [
      item("sidebar top", 60, 800),
      item("title", 220, 600, 400),
      item("sidebar middle", 60, 400),
      item("left top", 220, 450),
      item("photo caption", 330, 230, 200),
      item("right top", 570, 450),
      item("sidebar bottom", 60, 100),
      item("left bottom", 220, 150, 120),
      item("middle bottom", 370, 150, 120),
      item("right bottom", 525, 150, 120),
    ];
    const order = readingZones(page, declaredZones(NEWSPAPER)).map((segment) =>
      segment.lines.flat().map((it) => it.text),
    );
    // Failure value: the sidebar in three pieces between the article's slices. As the PDF stands (the owner,
    // 06/12/2026): the editorial on the left, the article's title over its three columns.
    expect(order).toEqual([
      ["sidebar top", "sidebar middle", "sidebar bottom"],
      ["title"],
      ["left top", "left bottom"],
      ["photo caption", "middle bottom"],
      ["right top", "right bottom"],
    ]);
    const segments = readingZones(page, declaredZones(NEWSPAPER));
    expect(segments.map((segment) => segment.besideColumns ?? segment.capsColumns ?? segment.isColumn)).toEqual([
      "left",
      true,
      true,
      true,
      true,
    ]);
    expect(segments[1]!.capsColumns).toBe(true);
  });
});

describe("the rows of a line are measured once (review of 06/12/2026: every pair of cuts measured them again)", () => {
  it("the newspaper's four cuts: at most one measure each", () => {
    let calls = 0;
    declaredZones(NEWSPAPER, () => {
      calls += 1;
      return false;
    });
    // Failure value: one measure per ordered pair of cuts, at each level of the tree.
    expect(calls).toBeLessThanOrEqual(4);
  });
});

describe("declaredZones: a line a column family drew beside a framed box marks its zone (16/12/2026, 23-inca p3)", () => {
  it("the family's line gives its zone the box's side; a line of the general search gives none", () => {
    // FAILS WITH (16/12/2026): AssertionError: expected [ undefined, undefined ] to deeply equal [ 'right', undefined ]
    // — the zone did not carry the side of the family's box.
    const family = declaredZones([{ x: 339, top: 474, bottom: 308, framedBox: "right" }]);
    const general = declaredZones([{ x: 339, top: 474, bottom: 308 }]);
    expect([family[0]?.framedBox, general[0]?.framedBox]).toEqual(["right", undefined]);
  });

  it("a family line that steps into another is no box's zone: no side", () => {
    const zones = declaredZones([
      { x: 300, top: 500, bottom: 400, framedBox: "left" },
      { x: 320, top: 410, bottom: 200 },
    ]);
    expect(zones.map((zone) => zone.framedBox)).toEqual([undefined]);
  });
});
