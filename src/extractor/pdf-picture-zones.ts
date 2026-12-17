/** THE COLUMN ZONES OF A PAGE WITH TABLES THAT HOLD A PICTURE (17/12/2026, 282-dsfa p1). A page with a grid is read by
 *  the table stage, whose prose knows one cut and only text (`./pdf-page-tables.ts#renderPageTables`): a letterhead
 *  above a table, the logo on the left and the department's lines on the right, came out stacked, the logo first. A
 *  declared column zone (`columns/pdf-page-columns.ts`) that holds a picture and lies clear of every table is read as on
 *  a page without a table (`page-plan/pdf-image-anchors.ts#readPageWithImages`, handed in by the stage): the picture in
 *  its cell, each picture within one band of the zone. Every other zone of such a page is read as before (the table
 *  stage's prose).
 *  Decides: which zones are read so, and what each takes of the page (its lines, its pictures). NOT here: the reading
 *  itself, nor the order of the regions (`images/pdf-region-order.ts`).
 *  Holds no threshold. */

import type { IRBlock } from "doc-ir";
import type { DeclaredZone, ImageAnchor, PageRegion } from "../model";
import type { PdfTextRun } from "./pdf-source";

/** The declared zones of the page, and how a zone's lines and pictures are read. */
export interface PictureZoneReader {
  readonly zones: readonly DeclaredZone[];
  /** `zone`: the zone read, a zone of blocks side by side keeping one paragraph per line in its cells. */
  readonly read: (items: PdfTextRun[], anchors: ImageAnchor[], zone: DeclaredZone) => IRBlock[];
}

/** An image's vertical centre; its top when its bottom is unknown. */
const centreOf = (anchor: ImageAnchor): number =>
  anchor.bottom === undefined ? anchor.top : (anchor.top + anchor.bottom) / 2;

/** One region per zone read with its pictures, consuming the zone's band (the lines whose middle lies in it, the test
 *  `images/pdf-region-order.ts#interleaveRegions` drops them on); the pictures left to the flow. A zone with no text,
 *  nested, crossing a table's band, with a cut that steps or a picture over a cut, is left as it was. */
export function pictureZoneRegions(
  reader: PictureZoneReader | undefined,
  tables: readonly { top: number; bottom: number }[],
  items: readonly PdfTextRun[],
  anchors: readonly ImageAnchor[],
): { regions: PageRegion[]; rest: ImageAnchor[] } {
  const regions: PageRegion[] = [];
  let rest = [...anchors];
  for (const zone of reader?.zones ?? []) {
    if (zone.inner !== undefined || tables.some((table) => table.bottom < zone.top && table.top > zone.bottom))
      continue;
    const inZone = (y: number): boolean => y <= zone.top && y >= zone.bottom;
    const pictures = rest.filter((anchor) => inZone(centreOf(anchor)));
    const lines = items.filter((run) => inZone(run.y + run.height / 2));
    // A zone of blocks side by side (`rows/families/side-by-side-blocks.ts`) is read so without a picture too.
    if ((pictures.length === 0 && zone.blocks !== true) || !lines.some((run) => run.text.trim() !== "")) continue;
    // Each picture within one band: a picture over a cut is no cell of the zone (`49` p8, a diagram across the zone).
    const acrossCut = (anchor: ImageAnchor): boolean =>
      anchor.xMax === undefined || zone.cuts.some((cut) => anchor.xMin < cut && anchor.xMax! > cut);
    if (zone.steps !== undefined || pictures.some(acrossCut)) continue;
    regions.push({
      top: zone.top,
      bottom: zone.bottom,
      xMin: [...lines.map((run) => run.x), ...pictures.map((anchor) => anchor.xMin)].reduce((a, b) => Math.min(a, b)),
      blocks: reader!.read(lines, pictures, zone),
      consumesBand: true,
      box: { top: zone.top, bottom: zone.bottom, xMin: Number.NEGATIVE_INFINITY, xMax: Number.POSITIVE_INFINITY },
    });
    rest = rest.filter((anchor) => !pictures.includes(anchor));
  }
  return { regions, rest };
}
