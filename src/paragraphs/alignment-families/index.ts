/** CASE FAMILIES OF A BLOCK'S ALIGNMENT (the trajectory decided on 13/12/2026: every new case becomes a family; later,
 *  their specimens train a small embedded model). The general rule (`../alignment.ts`) reads each line against its
 *  container; a sweep of the 79 bench PDFs (15/12/2026) found populations it misreads, each a family here. A family
 *  VETOES: when its measured condition holds, the alignment it names is refused, and the block stays left.
 *  Decides: which family, if any, refuses an alignment to one block (`refusingFamilyOf`).
 *  NOT here: the general rule, nor the container (`../alignment-container.ts`).
 *  Called by: `../alignment.ts#alignmentOf`, before it answers.
 *
 *  Facts measured on 15/12/2026:
 *  | fact                                         | table of contents (02 p4, 10 p3) | 55-PA p3 prose        | kept (10 p2; 55 p3) |
 *  | a line ends in leader dots and a page number | every entry, on one line at least | -                    | no                  |
 *  | centre difference of two lines               | -                                 | 2.05 (left: 0)       | -                   |
 *  | one line, left edge of an uncentred line     | -                                 | 0 pt apart (72 / 72) | header 189: none    |
 */
import type { AlignedLine, BlockAlignment, HorizontalSpan } from "../alignment";
import { CONTENTS_ENTRY_WITHOUT_LEADER } from "./contents-entry-without-leader";
import { LINES_SHARING_AN_EDGE } from "./lines-sharing-an-edge";
import { ROTATED_TEXT } from "./rotated-text";
import { SINGLE_LINE_AT_TEXT_EDGE } from "./single-line-at-text-edge";
import { TABLE_OF_CONTENTS_LINE } from "./table-of-contents-line";

/** What a family measures: the block's lines, in reading order, the container they are read in, and the left edges of
 *  the lines around the block that the general rule does not call centred. */
export interface AlignmentFacts {
  readonly lines: readonly AlignedLine[];
  readonly container: HorizontalSpan;
  /** Sorted ascending (`../alignment.ts#alignmentReader`): a family searches it by halves. */
  readonly uncentredLefts: readonly number[];
}

/** A page where the family was seen, and the owner's verdict on the blocks it selects. */
export interface AlignmentFamilySpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The paragraphs and headings of the page this specimen speaks of, by their text (spaces folded). */
  readonly selects: RegExp;
  /** The alignment each selected block must carry; « left » is none written. */
  readonly align: BlockAlignment | "left";
  readonly date: string;
  readonly why: string;
}

export interface AlignmentFamily {
  readonly name: string;
  /** The alignments this family can refuse. */
  readonly refuses: readonly BlockAlignment[];
  /** Whether the block's facts put it in the family, for the alignment the general rule read. */
  readonly applies: (facts: AlignmentFacts, alignment: BlockAlignment) => boolean;
  readonly specimens: readonly AlignmentFamilySpecimen[];
}

export const ALIGNMENT_FAMILIES: readonly AlignmentFamily[] = [
  TABLE_OF_CONTENTS_LINE,
  CONTENTS_ENTRY_WITHOUT_LEADER,
  LINES_SHARING_AN_EDGE,
  SINGLE_LINE_AT_TEXT_EDGE,
  ROTATED_TEXT,
];

/** The first family that refuses this alignment to this block; `undefined` when none does, and the general rule's
 *  reading stands. */
export const refusingFamilyOf = (alignment: BlockAlignment, facts: AlignmentFacts): AlignmentFamily | undefined =>
  ALIGNMENT_FAMILIES.find((family) => family.refuses.includes(alignment) && family.applies(facts, alignment));
