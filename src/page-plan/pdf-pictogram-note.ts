/** A ROW OF A ZONE WHERE A SMALL PICTOGRAM STANDS ALONE IN ITS CELL BESIDE A SHORT NOTE (family « pictogram note »,
 *  `./families/pictogram-note.ts`): published as columns, picture then note in page order, no border around them (the
 *  owner, 16/12/2026, 06-sshrcs p23: the one-row table drew a bordered box around a simple note). The publisher renders a
 *  `columns` block at the top of a tab as a layout, side by side.
 *  Every other row with a picture alone in a cell stays one table of one row (`./pdf-image-anchors.ts#renderRow`).
 *  Decides: the facts measured on such a row, and the block it becomes. NOT here: the condition (the family), the picture
 *  cell itself (`images/pdf-zone-images.ts#addPictureCells`).
 *  Called by: `./pdf-image-anchors.ts#readColumnsWithImages`. */
import type { IRBlock } from "doc-ir";

import { computeMaximum, computeMinimum } from "../util";
import type { DeclaredZone, ImageAnchor } from "../model";
import { rowPlaceOf } from "../rows";
import { PICTOGRAM_NOTE, type PictogramNoteFacts } from "./families/pictogram-note";
import type { PdfTextRun } from "../extractor/pdf-source";

/** The distinct baselines of runs, sorted from the top: a run starts a new one when it lies more than half its own font
 *  size under the last. */
const countBaselines = (runs: readonly PdfTextRun[]): number => {
  let count = 0;
  let last = Number.POSITIVE_INFINITY;
  for (const run of [...runs].sort((first, second) => second.y - first.y)) {
    if (last - run.y > run.fontSize / 2) count += 1;
    last = Math.min(last, run.y);
  }
  return count;
};

/** The facts of a picture and the lines beside it; `undefined` when the picture has no box or the lines no ink. */
export function pictogramNoteFactsOf(
  picture: ImageAnchor,
  note: readonly (readonly PdfTextRun[])[],
): PictogramNoteFacts | undefined {
  if (picture.bottom === undefined || picture.xMax === undefined) return undefined;
  const inked = note.map((line) => line.filter((run) => run.text.trim() !== "")).filter((line) => line.length > 0);
  const ink = inked.flat();
  if (ink.length === 0) return undefined;
  const top = computeMaximum(ink, (run) => run.y + run.height);
  const bottom = computeMinimum(ink, (run) => run.y);
  const declared = picture.blocks.find((block) => block.kind === "image");
  return {
    pictureWidth: picture.xMax - picture.xMin,
    pictureHeight: picture.top - picture.bottom,
    declaredWidth: declared?.kind === "image" ? declared.ref.widthPt : undefined,
    noteLines: inked.length,
    noteBaselines: countBaselines(ink),
    overshoot: Math.max(0, top - picture.top, picture.bottom - bottom),
  };
}

/** Two pictures this close on every edge, of one image, are one picture painted twice (06-sshrcs p55: 0.5 pt apart).
 *  Starting value to calibrate. */
const REPAINT_PT = 1;

/** The image a picture shows, by its bytes' hash; `undefined` when it shows none or several. */
const shaOf = (picture: ImageAnchor): string | undefined => {
  const images = picture.blocks.filter((block) => block.kind === "image");
  return images.length === 1 && images[0]!.kind === "image" ? images[0]!.ref.sha256 : undefined;
};

/** The same image painted again at the same place. */
const isRepaint = (first: ImageAnchor, second: ImageAnchor): boolean =>
  shaOf(first) !== undefined &&
  shaOf(first) === shaOf(second) &&
  [
    [first.top, second.top],
    [first.bottom, second.bottom],
    [first.xMin, second.xMin],
    [first.xMax, second.xMax],
  ].every(([one, other]) => one !== undefined && other !== undefined && Math.abs(one - other) <= REPAINT_PT);

/** The row as columns in page order when it is two bands, one a single picture alone in its cell (`picturesOf`, the
 *  cell holding nothing but images; a repaint of it counts as it and is published once), the other a note the family
 *  holds; any other row: `undefined`. A row of a zone of rows (`rows/pdf-row-zones.ts`) belongs to its grid: never
 *  columns on its own. */
export function pictogramNoteColumns(
  bands: readonly PdfTextRun[][][],
  cells: readonly (readonly IRBlock[])[],
  picturesOf: (band: PdfTextRun[][]) => readonly ImageAnchor[] | undefined,
  zones: readonly DeclaredZone[] = [],
): IRBlock | undefined {
  if (bands.length !== 2 || cells.length !== 2 || rowPlaceOf(zones, bands) !== undefined) return undefined;
  const pictured = bands.map(picturesOf);
  const at = pictured.findIndex((pictures) => pictures !== undefined);
  const [picture, ...repaints] = pictured[at] ?? [];
  if (picture === undefined || pictured[1 - at] !== undefined) return undefined;
  if (!repaints.every((repaint) => isRepaint(picture, repaint))) return undefined;
  const pictureCell = cells[at]!;
  if (pictureCell.length === 0 || pictureCell.some((block) => block.kind !== "image")) return undefined;
  const facts = pictogramNoteFactsOf(picture, bands[1 - at]!);
  if (facts === undefined || !PICTOGRAM_NOTE.applies(facts)) return undefined;
  const once = repaints.length === 0 ? pictureCell : pictureCell.slice(0, 1);
  return { kind: "columns", cells: cells.map((blocks, index) => (index === at ? [...once] : [...blocks])) };
}
