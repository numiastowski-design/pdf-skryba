/** FAMILY « PICTURE ROW »: pictures set side by side on one band with no text between them (a row of logos at the
 *  head of a page). Each was a region of its own, read top to bottom: stacked (38-SOP p1, « Home Office » left of
 *  « Department of Justice »), or split (31-Guide p1, five logos: two in a table, three stacked). The owner,
 *  17/12/2026: one row side by side.
 *  The condition, measured on the regions: two or more regions of pictures only (an image, or a one-row table of
 *  images), each with its box; left to right, none overlaps the next in x (`TOUCH_PT` of play) and each shares at least
 *  `MIN_SHARED_HEIGHT` of the lower of their two heights; no text stands inside the row's box.
 *  Decides: which regions make a row, and the region that publishes it: one table of one row, a picture per cell.
 *  NOT here: the order of the regions (`../pdf-region-order.ts`, the caller), the pictures themselves.
 *  Specimens (17/12/2026): `pdf/38-SOP-Video-Appraisals-Word365.pdf` p1 (two logos, 65 and 101 pt high, sharing 65 pt),
 *  `pdf/31-Guide-Demarche-AAP-LibreOffice.pdf` p1 (five logos, 51 to 104 pt high, sharing 50 pt at least). */
import type { IRBlock } from "doc-ir";
import type { PageRegion } from "../../model";

/** Starting values to calibrate. Two neighbours of a row share this share of the lower one's height: the specimens
 *  share all of it (1.0); two pictures merely staggered share less than half. */
const MIN_SHARED_HEIGHT = 0.5;
/** Two neighbours may touch or overlap by this much in x (31-Guide p1: 272.0 and 272.0). */
const TOUCH_PT = 1;

type Box = NonNullable<PageRegion["box"]>;

/** A text's box: its middle is enough to say it stands in the row. */
export interface RowText {
  readonly x: number;
  readonly y: number;
}

/** The pictures of a region, when it holds pictures only: an image, or a one-row table of images. */
function picturesOf(region: PageRegion): IRBlock[] | undefined {
  if (region.consumesBand || region.box === undefined || region.blocks.length === 0) return undefined;
  if (region.blocks.every((block) => block.kind === "image")) return region.blocks;
  const [table] = region.blocks;
  if (region.blocks.length !== 1 || table?.kind !== "table" || table.rows.length !== 1) return undefined;
  const cells = table.rows[0]!.cells;
  return cells.every((cell) => cell.blocks.length === 1 && cell.blocks[0]!.kind === "image")
    ? cells.map((cell) => cell.blocks[0]!)
    : undefined;
}

const shared = (a: Box, b: Box): number => Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom);

/** Whether `next` follows `last` in a row. */
const follows = (last: Box, next: Box): boolean =>
  next.xMin >= last.xMax - TOUCH_PT &&
  shared(last, next) >= MIN_SHARED_HEIGHT * Math.min(last.top - last.bottom, next.top - next.bottom);

/** The regions with every row of pictures made one region. Bounded: linear in the regions after their sort. */
export function withPictureRows(regions: readonly PageRegion[], texts: readonly RowText[]): PageRegion[] {
  const pictured = regions
    .map((region) => ({ region, pictures: picturesOf(region) }))
    .filter(
      (entry): entry is { region: PageRegion & { box: Box }; pictures: IRBlock[] } => entry.pictures !== undefined,
    )
    .sort((a, b) => a.region.box.xMin - b.region.box.xMin);
  const rows: (typeof pictured)[] = [];
  for (const entry of pictured) {
    const row = rows.find((open) => follows(open[open.length - 1]!.region.box, entry.region.box));
    if (row === undefined) rows.push([entry]);
    else row.push(entry);
  }
  const merged = new Map<PageRegion, PageRegion | null>();
  for (const row of rows) {
    if (row.length < 2) continue;
    const box = {
      top: Math.max(...row.map(({ region }) => region.box.top)),
      bottom: Math.min(...row.map(({ region }) => region.box.bottom)),
      xMin: row[0]!.region.box.xMin,
      xMax: Math.max(...row.map(({ region }) => region.box.xMax)),
    };
    if (texts.some((text) => text.x > box.xMin && text.x < box.xMax && text.y > box.bottom && text.y < box.top))
      continue;
    const cells = row.flatMap(({ pictures }) => pictures.map((picture) => ({ blocks: [picture] })));
    merged.set(row[0]!.region, {
      top: box.top,
      bottom: box.top,
      xMin: box.xMin,
      blocks: [{ kind: "table", rows: [{ cells }] }],
      consumesBand: false,
      orderAt: (box.top + box.bottom) / 2,
      box,
    });
    for (const { region } of row.slice(1)) merged.set(region, null);
  }
  if (merged.size === 0) return [...regions];
  return regions.flatMap((region) => {
    const into = merged.get(region);
    return into === undefined ? [region] : into === null ? [] : [into];
  });
}
