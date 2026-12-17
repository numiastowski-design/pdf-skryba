import { describe, expect, it } from "vitest";

import type { PageRegion } from "../../model";
import { withPictureRows } from "./picture-row";

/** An image region with its box (default user space, y upwards), as `../tagged-images.ts#createImageRegion` makes it. */
const picture = (xMin: number, xMax: number, bottom: number, top: number, name: string): PageRegion => ({
  top,
  bottom: top,
  xMin,
  blocks: [{ kind: "image", ref: { kind: "inline", data: name, mime: "image/png" }, alt: name } as never],
  consumesBand: false,
  orderAt: (top + bottom) / 2,
  box: { top, bottom, xMin, xMax },
});

describe("picture row: logos side by side with no text between them are one row", () => {
  // 38-SOP p1 (17/12/2026): « Home Office » 56.7-206.9 × 734.5-799.4, « Department of Justice » 392.4-543.9 × 698.1-799.4.
  const left = picture(56.7, 206.9, 734.5, 799.4, "home");
  const right = picture(392.4, 543.9, 698.1, 799.4, "justice");

  it("38-SOP p1: two logos make one table of one row", () => {
    const out = withPictureRows([right, left], []);
    // FAILS WITH (17/12/2026): Cannot find module './picture-row' — the two logos stacked, one region each.
    expect(out).toHaveLength(1);
    const table = out[0]!.blocks[0]!;
    expect(
      table.kind === "table" && table.rows[0]!.cells.map((cell) => (cell.blocks[0] as { alt?: string }).alt),
    ).toEqual(["home", "justice"]);
  });

  it("a text between them, staggered pictures, or one picture: no row", () => {
    // Failure value: one region.
    expect(withPictureRows([left, right], [{ x: 300, y: 760 }])).toHaveLength(2);
    expect(withPictureRows([left, picture(392.4, 543.9, 600, 740, "low")], [])).toHaveLength(2);
    expect(withPictureRows([left], [])).toHaveLength(1);
  });
});
