/** THE ALIGNMENT OF A BLOCK, read from its geometry (decided 15/12/2026, the owner: measured on the PDF's own page). It
 *  DECIDES, for the lines of one paragraph or heading and the container they are read in, whether the block is centred,
 *  set right, or left (the default, never written).
 *
 *  A line is CENTRED when its centre sits closer to the container's centre than either of its edges sits to the
 *  container's edge; SET RIGHT when its right gap is smaller than both its left gap and its centre offset; LEFT
 *  otherwise. A comparison, not a threshold, in the manner of `./pdf-line-breaks.ts#isCentredPair`: no tolerance, and a
 *  tie is left (a full-width justified line has every distance at zero). A block takes an alignment only when EVERY one
 *  of its lines has it: one line that disagrees leaves the block left.
 *
 *  A FAMILY VETOES before this rule answers (`./alignment-families/`, 15/12/2026): a population the rule misreads.
 *
 *  A line its container does not hold (a negative gap on either side) gives its block no alignment: abstain.
 *
 *  NOT here: which container a block is read in (`./alignment-container.ts`), nor what keeps an alignment. A block set
 *  beside another and a block opening with a marker are never measured (`./pdf-paragraphs.ts`); table cells and list
 *  items are measured, then stripped (`./alignment-scope.ts`).
 *  Called by: `./pdf-paragraphs.ts#flushParagraph`, for paragraphs and headings alike. */

import type { IRBlock } from "doc-ir";

import { refusingFamilyOf } from "./alignment-families";

/** The alignments a block can carry; left is the absence of one. */
export type BlockAlignment = NonNullable<Extract<IRBlock, { kind: "paragraph" }>["align"]>;

/** A horizontal span on the page, in PDF points. */
export interface HorizontalSpan {
  readonly left: number;
  readonly right: number;
}

/** A line as the alignment reads it: its edges, and its text and direction for the families that read them
 *  (`./alignment-families/`). */
export interface AlignedLine extends HorizontalSpan {
  readonly text: string;
  /** Written in a turned direction (`Line.isRotated`); absent, horizontal. */
  readonly isRotated?: true;
}

/** The alignment of one line in its container; `undefined` is left. */
const lineAlignment = (line: HorizontalSpan, container: HorizontalSpan): BlockAlignment | undefined => {
  const gapLeft = line.left - container.left;
  const gapRight = container.right - line.right;
  // A line its container does not hold: the discriminant is undefined there (a negative gap beats every distance).
  if (gapLeft < 0 || gapRight < 0) return undefined;
  const centreOffset = Math.abs((line.left + line.right) / 2 - (container.left + container.right) / 2);
  if (centreOffset < gapLeft && centreOffset < gapRight) return "center";
  if (gapRight < gapLeft && gapRight < centreOffset) return "right";
  return undefined;
};

/** The alignment of a block: the one EVERY line shares, unless a family refuses it (`./alignment-families/`), or
 *  `undefined` (left) — and `undefined` when there is no line or no container to measure against. `uncentredLefts`: the
 *  left edges of the lines around the block that the rule does not call centred (`alignmentReader`). */
export const alignmentOf = (
  lines: readonly AlignedLine[],
  container: HorizontalSpan | undefined,
  uncentredLefts: readonly number[],
): BlockAlignment | undefined => {
  if (container === undefined || lines.length === 0) return undefined;
  const first = lineAlignment(lines[0]!, container);
  if (first === undefined || !lines.every((line) => lineAlignment(line, container) === first)) return undefined;
  return refusingFamilyOf(first, { lines, container, uncentredLefts }) === undefined ? first : undefined;
};

/** The alignment of each block of a segment: the lines of the segment that the rule, read line by line in each one's
 *  own container, does not call centred lend their left edges to the families (`alignmentOf`). The segment is what the
 *  paragraph reader holds: a band or a column of the page, not always the whole page. No container reader, no
 *  alignment reader: no block is aligned. */
export const alignmentReader = <L extends AlignedLine>(
  segment: readonly L[],
  containerOf: ((lines: readonly L[]) => HorizontalSpan | undefined) | undefined,
): ((lines: readonly L[]) => BlockAlignment | undefined) | undefined => {
  if (containerOf === undefined) return undefined;
  const uncentredLefts = segment
    .flatMap((line) => {
      const container = containerOf([line]);
      return container !== undefined && lineAlignment(line, container) === "center" ? [] : [line.left];
    })
    .sort((a, b) => a - b);
  return (lines) => alignmentOf(lines, containerOf(lines), uncentredLefts);
};
