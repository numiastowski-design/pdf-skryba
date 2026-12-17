/** THE GEOMETRIC HALF of the paragraph decision, asked once nothing else decided (`./pdf-paragraphs.ts#junctionOf`):
 *  `previous` is short, and the question is whether it is short BECAUSE the author ended there. Its case families
 *  (`./break-families/index.ts`) answer first, then the general rule.
 *  Moved from `./pdf-paragraphs.ts` on 15/12/2026, with the families it now asks.
 *  NOT here: the predicates themselves (`./pdf-line-breaks.ts`, `./pdf-aside-limits.ts`). */
import type { Line } from "../model";
import { familyDecidingBreak } from "./break-families";
import { fallsShortBesideAPicture } from "./pdf-aside-limits";
import {
  continuesCentredLine,
  hangsFromMarker,
  isCentredPair,
  isDeliberateBreak,
  opensASiblingItem,
} from "./pdf-line-breaks";

/** What the segment lends to the paragraph decision: its other lines, its right margin, and the two readers that
 *  answer a question about a PAIR of lines — the same for every line of the segment. */
export interface SegmentContext {
  readonly lines: readonly Line[];
  readonly marginRight: number;
  readonly centredContainerWidth:
    ((line: Line, next: Line, segment: readonly Line[]) => number | undefined) | undefined;
  readonly asideLimitOf: (line: Line) => number | undefined;
  /** Is a size a heading size on this page? For two heading lines of one block (`headings/pdf-heading-blocks.ts`). */
  readonly isHeadingSize: (size: number) => boolean;
  /** The segment's median baseline gap (`medianGapOf`), 0 when unknown: its own line pitch. */
  readonly medianGap: number;
  /** The line pitch the pair ending at the segment's line `index` is judged against (`./line-pitch.ts`), 0 when unknown. */
  readonly pitchAround: (index: number) => number;
  /** The right edge of the document's body text area (`./body-text-area.ts`), when known. */
  readonly bodyTextRight: number | undefined;
}

/**
 * THE LINE ABOVE IS JUDGED ON THE OBSTACLE *IT* HAD. The question asked here is « does `previous` stop short? », so only
 * `previous`'s own geometry can answer it. Were both lines required to share the picture, the pair crossing the
 * picture's BOTTOM edge would fall back on the segment's margin — a width `previous` could never reach, the picture being
 * in the way — and the line would be declared deliberately short and cut.
 */
export const breaksOnGeometry = (
  previous: Line,
  line: Line,
  context: SegmentContext,
  /** `line`'s place in the segment, for the families that read the lines around the pair. */
  index?: number,
): boolean => {
  if (hangsFromMarker(previous, line)) return false;
  // Read on demand: the container is searched among the page's boxes, and only a centred pair asks for it.
  const containerWidth = (): number | undefined => context.centredContainerWidth?.(previous, line, context.lines);
  const family = familyDecidingBreak({
    previous,
    line,
    marginRight: context.marginRight,
    containerWidth,
    bodyTextRight: context.bodyTextRight,
    segment: context.lines,
    ...(index === undefined ? {} : { index }),
  });
  if (family !== undefined) return family.breaks;
  if (isCentredPair(previous, line) && !continuesCentredLine(previous, line, containerWidth())) return true;
  const asideLimit = context.asideLimitOf(previous);
  if (asideLimit === undefined) return isDeliberateBreak(previous, line, context.marginRight);
  // Beside a picture too, a line that stops short ends its paragraph only when the next word would have fitted before
  // the lines' edge (07-gba p7, 15/12/2026: « … in mind. For » stops 23 pt short of that edge, 4.6 characters, and
  // « example, » is 47.8 pt wide). A next word of unknown width leaves the decision to the shortfall alone.
  const nextWordFits = line.firstWordWidth === 0 || isDeliberateBreak(previous, line, asideLimit);
  return (fallsShortBesideAPicture(previous, asideLimit) && nextWordFits) || opensASiblingItem(previous, line);
};
