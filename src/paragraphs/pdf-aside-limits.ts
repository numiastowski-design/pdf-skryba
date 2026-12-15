/** THE LINES THAT RUN BESIDE A PICTURE, measured against each other rather than against their segment's margin: which
 *  picture a line runs beside, the right edge the lines sharing it reach, and whether a line stops short of it.
 *  Moved from `./pdf-paragraphs.ts` on 15/12/2026, unchanged, to keep that file under its size baseline.
 *  NOT here: the paragraph decision that asks it (`./pdf-paragraphs.ts#breaksOnGeometry`). */

import type { ImageCandidate, Line } from "../model";

/**
 * A COLUMN RUNNING ALONGSIDE A PICTURE IS MEASURED AGAINST ITS OWN LINES: a line is judged against the lines that touch
 * the same picture, with a slack of this many characters. A picture narrows the column it stands beside: those lines stop
 * at the picture, far short of the SEGMENT's margin, so `isDeliberateBreak` would call every one of them deliberate and
 * publish the column as one paragraph per line. The reference for such a line is the right edge of the lines sharing its
 * picture, and nothing else moves. Starting value to calibrate.
 *
 * WHY NOT THE PICTURE'S OWN EDGE: the lines' own edge needs no gutter constant and says what the text actually did.
 * WHY NOT A MARGIN SHARED BY N LINES anywhere on the page: it collapses on ragged-right text where no pair of lines shares
 * an edge (`measureSegment`). Beside a picture the group is given by the geometry, not by a count.
 *
 * WRITTEN LIMIT: this heals only a column that runs beside a picture. A ragged-right column with no picture keeps its
 * staircase.
 */
const SLACK_CHARS_BESIDE_A_PICTURE = 4;

/** `line` stops more than `SLACK_CHARS_BESIDE_A_PICTURE` characters short of `limit`, the right edge of the lines that
 *  share its picture. The character width is the line's OWN mean advance — its width over its character count — so no
 *  font metric is read and the measure follows the size of the text it judges. */
export const fallsShortBesideAPicture = (line: Line, limit: number): boolean => {
  const characters = line.text.length;
  if (characters === 0) return false;
  const advance = (line.right - line.left) / characters;
  return advance > 0 && limit - line.right > SLACK_CHARS_BESIDE_A_PICTURE * advance;
};

/** The right edge each line is judged against when it runs beside a picture: the furthest right reached by the lines
 *  sharing that same picture. Read once per segment, so the question costs nothing per line. */
export const asideLimitsOf = (
  lines: readonly Line[],
  asidePicture: ((line: Line) => number | undefined) | undefined,
  marginRight: number,
): ((line: Line) => number | undefined) => {
  if (asidePicture === undefined) return () => undefined;
  // A PICTURE THAT STANDS BEYOND THE SEGMENT'S OWN MARGIN NARROWS NOTHING: it belongs to another column of the page,
  // and the lines here already reach their end. Without this the photo of a third column would take over the reading
  // of the first one.
  const narrowingPicture = (line: Line): number | undefined => {
    const picture = asidePicture(line);
    return picture !== undefined && picture < marginRight ? picture : undefined;
  };
  const edges = new Map<number, number>();
  for (const line of lines) {
    const picture = narrowingPicture(line);
    if (picture !== undefined) edges.set(picture, Math.max(edges.get(picture) ?? line.right, line.right));
  }
  return (line) => {
    const picture = narrowingPicture(line);
    return picture === undefined ? undefined : edges.get(picture);
  };
};

/** THE PICTURE A LINE RUNS BESIDE, identified by its left edge: one whose box holds the line's baseline and which
 *  starts to the right of where the line stops. The lines it answers for are measured against each other
 *  (`fallsShortBesideAPicture`). */
export const asidePictureReader =
  (pictures: readonly ImageCandidate[]) =>
  (line: Line): number | undefined =>
    pictures.find((picture) => line.y <= picture.top && line.y >= picture.bottom && picture.xMin >= line.right)?.xMin;
