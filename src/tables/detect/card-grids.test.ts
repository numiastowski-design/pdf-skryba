import { describe, expect, it } from "vitest";

import { withCardRegions } from "./card-grids";

const grey = "#f4f6fb";
const fills = [45, 217, 389].flatMap((left) => [
  { color: grey, xMin: left, xMax: left + 160, yMin: 383, yMax: 510 },
  { color: grey, xMin: left, xMax: left + 160, yMin: 260, yMax: 372 },
]);
const fragments = [45, 217, 389].flatMap((left) =>
  [480, 342].flatMap((y) => [
    { text: "42", x: left + 11, y, width: 40, height: 26 },
    { text: "words of the card", x: left + 11, y: y - 18, width: 120, height: 9.5 },
    { text: "and more words", x: left + 11, y: y - 34, width: 100, height: 9.5 },
  ]),
);
const cardsBox = { colBoundaries: [45, 211, 383, 549], rowBoundaries: [510, 377.5, 260] };

describe("card grids made regions of their page", () => {
  it("dgf p1: the frame around the body gives way to the cards, its rows cut at the cards' box and kept", () => {
    // FAILS WITH (17/12/2026): Cannot find module './card-grids' — the cards were read inside the frame, as prose.
    // Then FAILS WITH (17/12/2026): expected [ { …(2) }, { …(2) } ] to match object [ { …(2) }, { …(2) }, { …(2) } ] —
    // the body row left the frame whole, its title with it (`../families/stat-cards.fixtures.test.ts`).
    const frame = { grid: { colBoundaries: [45, 550], rowBoundaries: [797, 762.4, 51.4] } };
    const entry = withCardRegions({ pageIndex: 0, origin: "vector-borders", regions: [frame] }, 0, fills, fragments);
    expect(entry?.regions?.map((region) => region.grid)).toMatchObject([
      { colBoundaries: [45, 550], rowBoundaries: [797, 762.4, 510] },
      { colBoundaries: [45, 550], rowBoundaries: [260, 51.4] },
      cardsBox,
    ]);
    expect(entry?.regions?.[2]?.cards?.flat()).toHaveLength(6);
  });

  it("a page with no grid gets one region, the cards", () => {
    const entry = withCardRegions(undefined, 3, fills, fragments);
    expect(entry).toMatchObject({ pageIndex: 3, origin: "vector-borders", regions: [{ grid: cardsBox }] });
  });

  it("abstains: a table of two columns meeting the cards, a grid read by alignment, no card", () => {
    // Failure value of each: an entry holding the cards.
    const table = { grid: { colBoundaries: [45, 300, 550], rowBoundaries: [400, 300] } };
    expect(withCardRegions({ pageIndex: 0, origin: "vector-borders", regions: [table] }, 0, fills, fragments)).toBe(
      undefined,
    );
    expect(withCardRegions({ pageIndex: 0, origin: "alignment-no-borders" }, 0, fills, fragments)).toBe(undefined);
    expect(withCardRegions(undefined, 0, fills.slice(0, 3), fragments)).toBe(undefined);
  });
});
