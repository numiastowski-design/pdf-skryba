/** Which rendered grid an image of the page goes into: the first grid whose box holds the image's centre, on both axes
 *  (`RECT_RULES["grid-claim"]`, the rectangle rule the IR declares). An image beside a table, in its height but not its
 *  width, is claimed by no grid.
 *  In the tables module since 11/12/2026 (split from `extractor/pdf-page-tables.ts`, which assembles the page): the claim
 *  is a table decision, read by that page assembly alone. */

import { holdsPoint, RECT_RULES, rawFromEdges } from "doc-ir/internal";

import type { ImageCandidate } from "../../extractor/pdf-model";

/** For each image, the index of the first region whose box holds its centre, or -1. */
export const claimingRegions = (
  imageCandidates: readonly ImageCandidate[],
  boxes: readonly { xMin: number; xMax: number; bottom: number; top: number }[],
): number[] => {
  const boxRects = boxes.map((box) =>
    rawFromEdges({ left: box.xMin, right: box.xMax, bottom: box.bottom, top: box.top }),
  );
  return imageCandidates.map((candidate) => {
    const x = (candidate.xMin + candidate.xMax) / 2;
    const y = (candidate.top + candidate.bottom) / 2;
    return boxRects.findIndex((rect) => holdsPoint(RECT_RULES["grid-claim"], rect, x, y));
  });
};
