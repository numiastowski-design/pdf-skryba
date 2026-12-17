/** The column zones of a page with tables that hold a picture (`./pdf-picture-zones.ts`, 17/12/2026, 282-dsfa p1). */
import { describe, expect, it } from "vitest";

import type { IRBlock } from "doc-ir";
import type { DeclaredZone, ImageAnchor } from "../model";
import type { PdfTextRun } from "./pdf-source";
import { pictureZoneRegions } from "./pdf-picture-zones";

const run = (text: string, x: number, y: number): PdfTextRun =>
  ({ text, x, y, width: 70, height: 11, fontSize: 11 }) as PdfTextRun;
const logo: ImageAnchor = { top: 771.1, bottom: 716.7, xMin: 77.3, xMax: 257.4, blocks: [] };
const ZONE: DeclaredZone = { top: 786.7, bottom: 718.7, cuts: [332.5] };
const lines = [
  run("[Abteilung]", 457.9, 746.5),
  run("Leitung:", 409.5, 734.1),
  run("DSFA [THEMA/SYSTEM]", 410.8, 789.1),
];
const read = (items: PdfTextRun[], anchors: ImageAnchor[]): IRBlock[] => [
  {
    kind: "paragraph",
    inlines: [{ text: `${anchors.length} picture, ${items.map((item) => item.text).join(" | ")}` }],
  },
];

describe("pictureZoneRegions", () => {
  it("282-dsfa p1: the letterhead zone over the box is read with its logo, the running title above left out", () => {
    // FAILS WITH (17/12/2026): Error: Cannot find module './pdf-picture-zones' imported from …/pdf-picture-zones.test.ts
    // — on a page with a table the zones were not read: the logo, then « [Abteilung] », then « Leitung: » stacked.
    const { regions, rest } = pictureZoneRegions({ zones: [ZONE], read }, [{ top: 690.2, bottom: 662.3 }], lines, [
      logo,
    ]);
    expect(rest).toEqual([]);
    expect(regions).toHaveLength(1);
    expect(regions[0]).toMatchObject({ top: 786.7, bottom: 718.7, consumesBand: true });
    expect(regions[0]!.blocks).toEqual([
      { kind: "paragraph", inlines: [{ text: "1 picture, [Abteilung] | Leitung:" }] },
    ]);
  });

  it("leaves a zone as it was when it crosses a table, holds no picture, or a picture lies over its cut", () => {
    const none = { regions: [], rest: [logo] };
    expect(pictureZoneRegions({ zones: [ZONE], read }, [{ top: 760, bottom: 700 }], lines, [logo])).toEqual(none);
    expect(pictureZoneRegions({ zones: [ZONE], read }, [], lines, [])).toEqual({ regions: [], rest: [] });
    const wide = { ...logo, xMax: 400 };
    expect(pictureZoneRegions({ zones: [ZONE], read }, [], lines, [wide])).toEqual({ regions: [], rest: [wide] });
    expect(pictureZoneRegions(undefined, [], lines, [logo])).toEqual(none);
  });
});
