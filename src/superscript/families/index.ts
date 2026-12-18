/** CASE FAMILIES OF THE NOTE NUMBERS: named cases of a small raised number that opens its note, or that ends its line
 *  as a call, each born from a real page, decided BESIDE the general rule (`../rules.ts#LEADING_CALL_GAP_EM`) and only ever adding to it (the trajectory
 *  decided on 13/12/2026: every new case becomes a family; later, their specimens train a small embedded model).
 *  Decides: whether a raised item's measured facts fall in a family.
 *  NOT here: the general rule, finding the item's host line and moving it (`../reseat.ts`), marking it a call
 *  (`../raised-call.ts`).
 *  Called by: `../reseat.ts#reseatSuperscripts` (the page flow only, `ReseatRules.noteNumberFamilies`) and
 *  `../raised-call.ts#isRaisedCall`. */
import { LARGE_NOTE_NUMBER } from "./large-note-number";
import { MARKED_NOTE } from "./marked-note";
import { SUPERSCRIPT_MAX_SIZE_RATIO } from "../rules";
import { NOTE_CALL_TOUCHING_LINE_END } from "./note-call-touching-line-end";
import { WORD_SPACED_NOTE_NUMBER } from "./word-spaced-note-number";

/** What is measured of a raised item that ends before its host line's left edge, nothing more: a family is written in
 *  these facts only. */
export interface NoteNumberFacts {
  /** The item's text, trimmed. */
  readonly text: string;
  /** The white between the item's right edge and the host line's left edge, in em of the host's size. */
  readonly gapEm: number;
  /** The item's size over its host's. */
  readonly sizeRatio: number;
  /** How far the item's baseline stands above its host's, in em of the host's size. */
  readonly riseEm: number;
}

/** A page where the family was seen: its note number must open the block of its note. */
export interface NoteNumberSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The note number. */
  readonly number: string;
  /** The first words of its note, which must be in the same block as the number. */
  readonly noteStart: string;
  readonly date: string;
  readonly why: string;
}

export interface NoteNumberFamily {
  readonly name: string;
  readonly applies: (facts: NoteNumberFacts) => boolean;
  /** The largest size, over its host's, the family takes. Absent, the general rule's (`../rules.ts`). */
  readonly maxSizeRatio?: number;
  readonly specimens: readonly NoteNumberSpecimen[];
}

export const NOTE_NUMBER_FAMILIES: readonly NoteNumberFamily[] = [
  WORD_SPACED_NOTE_NUMBER,
  MARKED_NOTE,
  LARGE_NOTE_NUMBER,
];

/** Whether a family holds this raised item as the number that opens its note. */
export const isFamilyNoteNumber = (facts: NoteNumberFacts): boolean =>
  NOTE_NUMBER_FAMILIES.some(
    (family) => facts.sizeRatio <= (family.maxSizeRatio ?? SUPERSCRIPT_MAX_SIZE_RATIO) && family.applies(facts),
  );

/** What is measured of a raised item that starts at or past its host line's right edge, nothing more. */
export interface TrailingCallFacts {
  /** The item's text, trimmed. */
  readonly text: string;
  /** How far past the host line's right edge the item starts, in em of the host's size (negative: inside). */
  readonly gapEm: number;
  /** Whether the host line's last item ends with a digit. */
  readonly hostEndsWithDigit: boolean;
}

/** A page where the family was seen: its call must close the words it follows, in their block, as a `sup`. */
export interface TrailingCallSpecimen {
  /** Under `fixtures/`. */
  readonly file: string;
  /** Counted from 1, as a reader of the PDF counts. */
  readonly page: number;
  /** The call. */
  readonly call: string;
  /** The words the call follows, at the end of its line. */
  readonly after: string;
  readonly date: string;
  readonly why: string;
}

export interface TrailingCallFamily {
  readonly name: string;
  readonly applies: (facts: TrailingCallFacts) => boolean;
  readonly specimens: readonly TrailingCallSpecimen[];
}

export const TRAILING_CALL_FAMILIES: readonly TrailingCallFamily[] = [NOTE_CALL_TOUCHING_LINE_END];

/** Whether a family holds this raised item as the call that ends its host line. */
export const isFamilyTrailingCall = (facts: TrailingCallFacts): boolean =>
  TRAILING_CALL_FAMILIES.some((family) => family.applies(facts));
