/** WHICH CELL AN IMAGE OF A DECLARED COLUMN ZONE GOES TO (04/12/2026): the zone holding the image's vertical centre, the
 *  band holding its horizontal centre. The page columns already say what stands side by side, so inside a zone an
 *  image neither cuts the page by height (`pdf-image-anchors.ts#interleaveImages` on the whole page) nor becomes a
 *  « picture | text » row (`page-plan/pdf-aside-figures.ts`): it joins the flow of its cell, at its height.
 *  Decides: the zone and band of an image, and of a band of lines, and the cell a picture alone makes. NOT here: reading the bands (`reading/pdf-bands.ts`), placing
 *  the image among the lines of its cell (`pdf-image-anchors.ts`). */

import type { DeclaredZone, ReadSegment, RowForm } from "../model";
import { cutAt } from "../columns";
import type { ImageAnchor } from "../model";
import type { PdfTextRun } from "../extractor/pdf-source";

/** A cell of a declared zone: the zone's index and the band's rank in it. */
export interface ZoneCell {
  zone: number;
  band: number;
  /** The group of rows the zone belongs to (`DeclaredZone.rows`), and how many columns the zone has. */
  rows?: number;
  width?: number;
  /** The form of the zone's rows (`DeclaredZone.form`); absent: a table. */
  form?: RowForm;
  /** The side of a column family's framed box, when the zone is that box and the text beside it
   *  (`DeclaredZone.framedBox`). */
  framedBox?: "left" | "right";
}

/** A zone with no zone inside it, and the width it covers (the whole page when it was not inside a band). */
interface Leaf extends DeclaredZone {
  xMin: number;
  xMax: number;
}

/** The leaves of a page's zones, computed once per zone list: every image and every band asked for them again (review
 *  of 06/12/2026). */
const leafCache = new WeakMap<readonly DeclaredZone[], Leaf[]>();
const leavesOf = (zones: readonly DeclaredZone[]): Leaf[] => {
  let leaves = leafCache.get(zones);
  if (leaves === undefined) {
    leaves = leafZones(zones);
    leafCache.set(zones, leaves);
  }
  return leaves;
};

/** The zones of a tree (`columns/pdf-zone-tree.ts`) whose cells hold no zone, in reading order: a band that holds zones gives
 *  their leaves, a band beside it (a sidebar) a zone of one cell. A flat list gives itself. The cells of an image and of
 *  a band of lines are those of the leaves: on the newspaper `sd-2479793` p1, the photo goes to the article's middle
 *  column (06/12/2026), not to the whole article's band. */
export function leafZones(zones: readonly DeclaredZone[], xMin = -Infinity, xMax = Infinity): Leaf[] {
  return zones.flatMap((zone) => {
    if (zone.inner === undefined) return [{ ...zone, xMin, xMax }];
    const edges = [xMin, ...zone.cuts, xMax];
    return edges.slice(1).flatMap((right, band) => {
      const inner = zone.inner?.[band];
      const left = edges[band]!;
      return inner === undefined
        ? [{ top: zone.top, bottom: zone.bottom, cuts: [], xMin: left, xMax: right }]
        : leafZones(inner, left, right);
    });
  });
}

const bandAt = (zone: DeclaredZone, x: number, y: number): number =>
  zone.cuts.filter((cut, index) => {
    const steps = zone.steps?.[index];
    return x >= (steps === undefined ? cut : cutAt(steps, y));
  }).length;

const zoneAt = (zones: readonly Leaf[], x: number, y: number): number =>
  zones.findIndex((zone) => y <= zone.top && y >= zone.bottom && x >= zone.xMin && x < zone.xMax);

/** Whether an image stands in a band that holds zones (an article's columns beside the page's sidebar), not in a band
 *  of its own (the sidebar's portrait). */
export function isInNestedZone(zones: readonly DeclaredZone[], anchor: ImageAnchor): boolean {
  const centreY = anchor.bottom === undefined ? anchor.top : (anchor.top + anchor.bottom) / 2;
  const centreX = anchor.xMax === undefined ? anchor.xMin : (anchor.xMin + anchor.xMax) / 2;
  const zone = zones.find((candidate) => centreY <= candidate.top && centreY >= candidate.bottom);
  return zone?.inner?.[bandAt(zone, centreX, centreY)] !== undefined;
}

/** Starting value to calibrate: a column an image covers by less than this share is not touched (an image's edge a few
 *  points past a gutter). Measured 06/12/2026: the photo of `sd-2479793` p1 runs 26 % into the columns under it, the
 *  iPad of `sd-5832532` p3 0 % into the third column. */
const TOUCHED_SHARE = 0.1;
/** The owner's rule (06/12/2026): an image over more than half of the width of a further column takes a cell across it. */
const SPANNED_SHARE = 0.5;

/** Where an image of a band that holds zones goes, by the share of EACH column it covers (the owner, 06/12/2026):
 *  - `cell`: it touches one column only, whatever its width;
 *  - `span`: it covers more than half of two columns or more: a cell across those, `first` to `last` of the columns of
 *    leaf `zone`, a smaller spill into another column ignored (the iPad of `sd-5832532` p3 under its two left columns);
 *  - `out`: it covers more than half of one column only and spills into another, where no cell fits: under the table,
 *    with its caption (`sd-2479793` p1, the owner's example of a straddle: within one column beside it, about 26 % of
 *    each further column under it).
 *  The columns are judged where the image stands, then under it, down to its leaf's foot: a gutter that steps counts at
 *  each of its pieces. An image in no leaf is judged on the leaf right above it; none: `out`.
 *  `left` and `right` close the page's outer columns (the edges of its ink). */
export type ImageSpan =
  { kind: "cell" } | { kind: "out" } | { kind: "span"; zone: number; first: number; last: number };

export function imageSpan(zones: readonly DeclaredZone[], anchor: ImageAnchor, left: number, right: number): ImageSpan {
  if (!isInNestedZone(zones, anchor)) return { kind: "cell" };
  const leaves = leavesOf(zones);
  const bottom = anchor.bottom ?? anchor.top;
  const centreY = (anchor.top + bottom) / 2;
  const xMax = anchor.xMax ?? anchor.xMin;
  const centreX = (anchor.xMin + xMax) / 2;
  const holding = zoneAt(leaves, centreX, centreY);
  const zone = holding >= 0 ? holding : leafAbove(leaves, centreX, anchor.top);
  const leaf = leaves[zone];
  if (leaf === undefined) return { kind: "out" };
  const clamp = (y: number): number => Math.min(leaf.top, Math.max(leaf.bottom, y));
  const pieces = leaf.steps?.flatMap((steps) => steps ?? []) ?? [];
  const heights = [
    clamp(centreY),
    ...pieces.filter((piece) => piece.bottom < anchor.top).map((piece) => clamp((piece.top + piece.bottom) / 2)),
  ];
  let span: ImageSpan = { kind: "cell" };
  for (const y of heights) {
    const cuts = leaf.cuts.map((cut, index) => {
      const steps = leaf.steps?.[index];
      return steps === undefined ? cut : cutAt(steps, y);
    });
    const edges = [Math.max(leaf.xMin, left), ...cuts, Math.min(leaf.xMax, right)];
    const shares = edges.slice(1).map((edge, column) => {
      const from = edges[column]!;
      return edge > from ? Math.max(0, Math.min(edge, xMax) - Math.max(from, anchor.xMin)) / (edge - from) : 0;
    });
    const touched = shares.flatMap((share, column) => (share >= TOUCHED_SHARE ? [column] : []));
    if (touched.length <= 1) continue;
    const covered = touched.filter((column) => shares[column]! > SPANNED_SHARE);
    if (covered.length <= 1) return { kind: "out" };
    if (span.kind === "cell") span = { kind: "span", zone, first: covered[0]!, last: covered.at(-1)! };
  }
  return span;
}

/** The leaf right above a point: its columns cover the point's x, its foot is the nearest above `top`. */
const leafAbove = (leaves: readonly Leaf[], x: number, top: number): number => {
  let found = -1;
  leaves.forEach((leaf, index) => {
    const isAbove = leaf.xMin <= x && leaf.xMax >= x && leaf.bottom >= top;
    if (isAbove && (found < 0 || leaf.bottom < leaves[found]!.bottom)) found = index;
  });
  return found;
};

/** The cell of an image, by its centre; `undefined` outside every zone (it then keeps the page-wide placement). */
export function cellOfImage(zones: readonly DeclaredZone[], anchor: ImageAnchor): ZoneCell | undefined {
  const leaves = leavesOf(zones);
  const centreY = anchor.bottom === undefined ? anchor.top : (anchor.top + anchor.bottom) / 2;
  const centreX = anchor.xMax === undefined ? anchor.xMin : (anchor.xMin + anchor.xMax) / 2;
  const zone = zoneAt(leaves, centreX, centreY);
  if (zone < 0) return undefined;
  return { zone, band: bandAt(leaves[zone]!, centreX, centreY) };
}

/** The cell a band of lines was read in (`reading/pdf-bands.ts#readingZones`), from its first inked run; `undefined` for
 *  full-width lines. */
export function cellOfLines(
  zones: readonly DeclaredZone[],
  lines: readonly (readonly PdfTextRun[])[],
): ZoneCell | undefined {
  const first = lines.flat().find((run) => run.text.trim() !== "");
  if (first === undefined) return undefined;
  const leaves = leavesOf(zones);
  const centreX = first.x + first.width / 2;
  const zone = zoneAt(leaves, centreX, first.y);
  if (zone < 0) return undefined;
  const rows = leaves[zone]!.rows;
  return {
    zone,
    band: bandAt(leaves[zone]!, centreX, first.y),
    ...(rows === undefined ? {} : { rows, width: leaves[zone]!.cuts.length + 1 }),
    ...(leaves[zone]!.form === undefined ? {} : { form: leaves[zone]!.form }),
    ...(leaves[zone]!.framedBox === undefined ? {} : { framedBox: leaves[zone]!.framedBox }),
  };
}

export const isSameCell = (a: ZoneCell | undefined, b: ZoneCell | undefined): boolean =>
  a !== undefined && b !== undefined && a.zone === b.zone && a.band === b.band;

/** The reading segments of a page, plus one EMPTY band for each zone cell that holds a published picture and no text
 *  (06/12/2026, booklet p5: a list beside a picture; the picture's cell had no line, so the zone read as one band, the
 *  list as plain prose, and the picture fell to the end of the page). Only a published picture (an anchor) makes a cell:
 *  a decoration the reader drops makes none, so no size threshold is needed. The new band goes among its zone's bands in
 *  the order of the cuts; `pictures` gives each new band its pictures. A zone with no text at all is left as it was:
 *  nothing in the band reading says where it stands (a row of logos, guide AAP p1). */
export function addPictureCells(
  segments: readonly ReadSegment<PdfTextRun>[],
  zones: readonly DeclaredZone[],
  anchors: readonly ImageAnchor[],
): { segments: ReadSegment<PdfTextRun>[]; pictures: Map<PdfTextRun[][], ImageAnchor[]> } {
  const pictures = new Map<PdfTextRun[][], ImageAnchor[]>();
  const cells = segments.map((segment) => (segment.isColumn ? cellOfLines(zones, segment.lines) : undefined));
  let out = [...segments];
  let outCells = [...cells];
  leavesOf(zones).forEach((_, zone) => {
    const at = outCells.findIndex((cell) => cell?.zone === zone);
    if (at < 0) return;
    const written = new Set(outCells.flatMap((cell) => (cell?.zone === zone ? [cell.band] : [])));
    const alone = new Map<number, ImageAnchor[]>();
    for (const anchor of anchors) {
      const cell = cellOfImage(zones, anchor);
      if (cell?.zone !== zone || written.has(cell.band)) continue;
      alone.set(cell.band, [...(alone.get(cell.band) ?? []), anchor]);
    }
    if (alone.size === 0) return;
    const entries = out.flatMap((segment, index) => {
      const cell = outCells[index];
      return cell?.zone === zone ? [{ segment, cell }] : [];
    });
    for (const [band, pictured] of alone) {
      const lines: PdfTextRun[][] = [];
      pictures.set(lines, pictured);
      entries.push({ segment: { lines, isColumn: true }, cell: { zone, band } });
    }
    entries.sort((first, second) => first.cell.band - second.cell.band);
    const keep = out.flatMap((segment, index) =>
      outCells[index]?.zone === zone ? [] : [{ segment, cell: outCells[index] }],
    );
    const merged = [...keep.slice(0, at), ...entries, ...keep.slice(at)];
    out = merged.map((entry) => entry.segment);
    outCells = merged.map((entry) => entry.cell);
  });
  return { segments: out, pictures };
}

/** The pictures of each zone that holds NO text, set side by side (06/12/2026, booklet p14: a logo beside a photo fell to
 *  the end of the page, after the banner below them). Such a zone has no band to join, so its pictures are placed like any
 *  wide picture of the page, at their height: two cells or more make ONE picture whose blocks are a row of cells, in the
 *  order of the cuts; a single picture stays itself. `outOfCells` lists the pictures that must not be placed in a cell. */
export function pictureRows(
  zones: readonly DeclaredZone[],
  anchors: readonly ImageAnchor[],
  items: readonly PdfTextRun[],
): { anchors: ImageAnchor[]; outOfCells: Set<ImageAnchor> } {
  const outOfCells = new Set<ImageAnchor>();
  let placed = [...anchors];
  leavesOf(zones).forEach((zone, index) => {
    const hasText = items.some(
      (run) =>
        run.text.trim() !== "" &&
        run.y <= zone.top &&
        run.y >= zone.bottom &&
        run.x + run.width / 2 >= zone.xMin &&
        run.x + run.width / 2 < zone.xMax,
    );
    if (hasText) return;
    const mine = placed.filter((anchor) => cellOfImage(zones, anchor)?.zone === index);
    if (mine.length === 0) return;
    const bands = [...new Set(mine.map((anchor) => cellOfImage(zones, anchor)!.band))].sort((a, b) => a - b);
    if (bands.length < 2) {
      for (const anchor of mine) outOfCells.add(anchor);
      return;
    }
    const cells = bands.map((band) => ({
      blocks: mine
        .filter((anchor) => cellOfImage(zones, anchor)!.band === band)
        .sort((first, second) => second.top - first.top)
        .flatMap((anchor) => anchor.blocks),
    }));
    const row: ImageAnchor = {
      top: Math.max(...mine.map((anchor) => anchor.top)),
      bottom: Math.min(...mine.map((anchor) => anchor.bottom ?? anchor.top)),
      xMin: Math.min(...mine.map((anchor) => anchor.xMin)),
      xMax: Math.max(...mine.map((anchor) => anchor.xMax ?? anchor.xMin)),
      blocks: [{ kind: "table", rows: [{ cells }] }],
    };
    outOfCells.add(row);
    placed = [...placed.filter((anchor) => !mine.includes(anchor)), row];
  });
  return { anchors: placed, outOfCells };
}
