/** WHICH CELL AN IMAGE OF A DECLARED COLUMN ZONE GOES TO (04/12/2026): the zone holding the image's vertical centre, the
 *  band holding its horizontal centre. The page columns already say what stands side by side, so inside a zone an
 *  image neither cuts the page by height (`pdf-image-anchors.ts#interleaveImages` on the whole page) nor becomes a
 *  « picture | text » row (`pdf-aside-figures.ts`): it joins the flow of its cell, at its height.
 *  Decides: the zone and band of an image, and of a band of lines. NOT here: reading the bands (`pdf-bands.ts`), placing
 *  the image among the lines of its cell (`pdf-image-anchors.ts`). */

import type { DeclaredZone } from "./pdf-bands";
import type { ImageAnchor } from "./pdf-model";
import type { PdfTextRun } from "./pdf-source";

/** A cell of a declared zone: the zone's index and the band's rank in it. */
export interface ZoneCell {
  zone: number;
  band: number;
}

const bandAt = (zone: DeclaredZone, x: number): number => zone.cuts.filter((cut) => x >= cut).length;

const zoneAt = (zones: readonly DeclaredZone[], y: number): number =>
  zones.findIndex((zone) => y <= zone.top && y >= zone.bottom);

/** The cell of an image, by its centre; `undefined` outside every zone (it then keeps the page-wide placement). */
export function cellOfImage(zones: readonly DeclaredZone[], anchor: ImageAnchor): ZoneCell | undefined {
  const centreY = anchor.bottom === undefined ? anchor.top : (anchor.top + anchor.bottom) / 2;
  const zone = zoneAt(zones, centreY);
  if (zone < 0) return undefined;
  const centreX = anchor.xMax === undefined ? anchor.xMin : (anchor.xMin + anchor.xMax) / 2;
  return { zone, band: bandAt(zones[zone]!, centreX) };
}

/** The cell a band of lines was read in (`pdf-bands.ts#readingZones`), from its first inked run; `undefined` for
 *  full-width lines. */
export function cellOfLines(
  zones: readonly DeclaredZone[],
  lines: readonly (readonly PdfTextRun[])[],
): ZoneCell | undefined {
  const first = lines.flat().find((run) => run.text.trim() !== "");
  if (first === undefined) return undefined;
  const zone = zoneAt(zones, first.y);
  if (zone < 0) return undefined;
  return { zone, band: bandAt(zones[zone]!, first.x + first.width / 2) };
}

export const isSameCell = (a: ZoneCell | undefined, b: ZoneCell | undefined): boolean =>
  a !== undefined && b !== undefined && a.zone === b.zone && a.band === b.band;
