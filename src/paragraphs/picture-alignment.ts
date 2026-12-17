/** THE ALIGNMENT OF A PICTURE ALONE ON ITS LINE (owner, 17/12/2026: « a picture standing alone on its line keeps the
 *  horizontal position it has on the page »; specimen `10-lpc` p1 to p47, the header logo at the right margin). Near the
 *  left margin it stays left (nothing written), centred on the text area it is centred, near the right margin it is set
 *  right.
 *
 *  ALONE ON ITS LINE: no text run of the page, turned or not, and no other picture meets the picture's height. A
 *  picture beside text is a cell of the page plan, not a line of its own; a row of logos is not a picture alone on its
 *  line (`31-Guide-Demarche-AAP` p1: five logos, which would come out one under the other, left, left, centred, left,
 *  right). Neither is aligned. The same picture painted twice on its box (`06-sshrcs` p34) is one picture.
 *
 *  THE SAME RULE AS A LINE OF TEXT (`./alignment.ts#alignmentOf`): the picture's box read as a one-line block, its gaps
 *  to the container's edges against the offset of its centre, its FAMILIES included: a picture whose left edge is the
 *  text's is not centred (`./alignment-families/single-line-at-text-edge.ts`; `01-osfi` p4 to p8, screenshots at the
 *  indent of a list's text, 36 pt in, 36 to 90 pt short of the right edge; the uncentred lefts are those of the page's
 *  text runs). No tolerance, a tie is left. The box is read inside the text
 *  area: a picture drawn past one margin stands at that margin. TWO READINGS MUST AGREE, else
 *  left: against the document's body text area (`./body-text-area.ts`), and against the page itself (from x = 0 to its
 *  width). A text area set off-centre on the page gives two answers for a picture between them: abstain.
 *
 *  No tolerance: a comparison, as for a line. Measured over the 193 fixture PDFs on 17/12/2026 (296 pictures with no
 *  text at their height): the two readings disagree on 62, left as they were — wide pictures from the left margin
 *  (the page reads them centred) and a portrait document's landscape pages, whose text area is not the page's
 *  (`10-lpc` p24 to p27, p43, p44, p46: the logo stays where the portrait header put it, 465 to 562 pt of 842).
 *
 *  NOT here: which pictures are asked — a figure we draw (`figures/`) never is (`extractor/pdf-page-figures.ts`) — nor
 *  where an alignment is kept: a picture in a table cell, a column or a list keeps none (`./alignment-scope.ts`).
 *  Called by: `extractor/pdf-page-figures.ts`, once per block picture. */

import { alignmentOf, lineAlignment, type BlockAlignment, type HorizontalSpan } from "./alignment";
import { SAME_LINE_PT } from "./rules";

/** A box on the page, in PDF points, y up. */
export interface PictureBox {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
}

/** What the rule reads of the page: its non-blank text runs, its pictures (the one asked about may be among them), the
 *  document's body text area and the page's width. */
export interface PicturePage {
  readonly texts: readonly PictureBox[];
  readonly pictures: readonly PictureBox[];
  readonly area: HorizontalSpan | undefined;
  readonly width: number;
}

/** The same box, to the point a line's edges are (`SAME_LINE_PT`): the picture itself, or a copy painted on it. */
const isSameBox = (a: PictureBox, b: PictureBox): boolean =>
  Math.abs(a.xMin - b.xMin) < SAME_LINE_PT &&
  Math.abs(a.xMax - b.xMax) < SAME_LINE_PT &&
  Math.abs(a.yMin - b.yMin) < SAME_LINE_PT &&
  Math.abs(a.yMax - b.yMax) < SAME_LINE_PT;

/** The alignment of a picture alone on its line, both readings agreeing; `undefined` (left) otherwise. */
export const pictureAlignment = (picture: PictureBox, page: PicturePage): BlockAlignment | undefined => {
  if (page.area === undefined) return undefined;
  const meets = (other: PictureBox): boolean => other.yMin < picture.yMax && other.yMax > picture.yMin;
  if (page.texts.some(meets) || page.pictures.some((other) => meets(other) && !isSameBox(other, picture))) {
    return undefined;
  }
  // Read inside the area: a header logo drawn into the margin (`10-lpc`, 38.8 pt past the right edge) stands at that edge.
  // Past both edges, the box clipped is the area itself, a tie: left.
  const area = page.area;
  // The text's left edges the rule does not call centred, for the families (`./alignment-families/`).
  const uncentredLefts = page.texts
    .flatMap(({ xMin, xMax }) => (lineAlignment({ left: xMin, right: xMax }, area) === "center" ? [] : [xMin]))
    .sort((a, b) => a - b);
  const clipped = { left: Math.max(picture.xMin, area.left), right: Math.min(picture.xMax, area.right), text: "" };
  const inArea = alignmentOf([clipped], area, uncentredLefts);
  const onPage = lineAlignment({ left: picture.xMin, right: picture.xMax }, { left: 0, right: page.width });
  return inArea === onPage ? inArea : undefined;
};
