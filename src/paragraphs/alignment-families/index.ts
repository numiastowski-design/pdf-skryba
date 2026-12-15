/** CASE FAMILIES OF A BLOCK'S ALIGNMENT (the trajectory decided on 13/12/2026: every new case becomes a family; later,
 *  their specimens train a small embedded model). The general rule (`../alignment.ts`) reads each line against its
 *  container; a sweep of the 79 bench PDFs (15/12/2026) found two populations it misreads, each a family here. A family
 *  VETOES: when its measured condition holds, the alignment it names is refused, and the block stays left.
 *  Decides: which family, if any, refuses an alignment to one block (`refusingFamilyOf`).
 *  NOT here: the general rule, nor the container (`../alignment-container.ts`).
 *  Called by: `../alignment.ts#alignmentOf`, before it answers.
 *
 *  Facts measured on 15/12/2026 (every comparison, no constant):
 *  | fact                                   | table of contents (02 p4, 10 p3) | 55-PA p3 prose    | genuine right (10 p2) |
 *  | gap left against the line's width      | 12 to 24 pt vs 300 to 455 pt     | -                 | 313 vs 154; 367 vs 100 |
 *  | centre difference of two lines         | -                                | 2.05 (left: 0)    | -                     |
 *  Known limit, left as it is (owner, 15/12/2026): a single full-width line in an indented body is judged by the general
 *  rule alone; no family can tell it from a centred one without knowing its column. */
import type { BlockAlignment, HorizontalSpan } from "../alignment";
import { LINES_SHARING_AN_EDGE } from "./lines-sharing-an-edge";
import { TABLE_OF_CONTENTS_LINE } from "./table-of-contents-line";

/** What a family measures: the block's lines, in reading order, and the container they are read in. */
export interface AlignmentFacts {
  readonly lines: readonly HorizontalSpan[];
  readonly container: HorizontalSpan;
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

export const ALIGNMENT_FAMILIES: readonly AlignmentFamily[] = [TABLE_OF_CONTENTS_LINE, LINES_SHARING_AN_EDGE];

/** The first family that refuses this alignment to this block; `undefined` when none does, and the general rule's
 *  reading stands. */
export const refusingFamilyOf = (alignment: BlockAlignment, facts: AlignmentFacts): AlignmentFamily | undefined =>
  ALIGNMENT_FAMILIES.find((family) => family.refuses.includes(alignment) && family.applies(facts, alignment));
