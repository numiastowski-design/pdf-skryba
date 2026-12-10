/** Where an image stands among the text lines it covers: the one rule that the three reading orders share (a page's
 *  regions, a table cell's paragraphs, a tagged page's anchors), so that they cannot drift apart.
 *  Not here: which lines an image covers (each reading order measures its own), nor the reasons and measurements behind
 *  each use, which stay with the callers. */

/** The vertical position at or below which a line comes AFTER the image. The image's median decides, unless it would
 *  fall BETWEEN two of the `covered` lines (some at or above it, some under it): then the image's top edge decides,
 *  so none of the lines it covers is split from the others. */
export const computeImageFrontier = (median: number, top: number, covered: readonly { middle: number }[]): number => {
  const isSplitByMedian = covered.some((line) => line.middle >= median) && covered.some((line) => line.middle < median);
  return isSplitByMedian ? top : median;
};
