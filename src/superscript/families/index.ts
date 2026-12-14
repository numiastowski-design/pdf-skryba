/** CASE FAMILIES OF THE NOTE NUMBERS: named cases of a small raised number that opens its note, each born from a real
 *  page, decided BESIDE the general rule (`../rules.ts#LEADING_CALL_GAP_EM`) and only ever adding to it (the trajectory
 *  decided on 13/12/2026: every new case becomes a family; later, their specimens train a small embedded model).
 *  Decides: whether a raised item's measured facts fall in a family.
 *  NOT here: the general rule, finding the item's host line and moving it (`../reseat.ts`), marking it a call
 *  (`../raised-call.ts`).
 *  Called by: `../reseat.ts#reseatSuperscripts` (the page flow only, `ReseatRules.noteNumberFamilies`) and
 *  `../raised-call.ts#isRaisedCall`. */
import { WORD_SPACED_NOTE_NUMBER } from "./word-spaced-note-number";

/** What is measured of a raised item that ends before its host line's left edge, nothing more: a family is written in
 *  these facts only. */
export interface NoteNumberFacts {
  /** The item's text, trimmed. */
  readonly text: string;
  /** The white between the item's right edge and the host line's left edge, in em of the host's size. */
  readonly gapEm: number;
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
  readonly specimens: readonly NoteNumberSpecimen[];
}

export const NOTE_NUMBER_FAMILIES: readonly NoteNumberFamily[] = [WORD_SPACED_NOTE_NUMBER];

/** Whether a family holds this raised item as the number that opens its note. */
export const isFamilyNoteNumber = (facts: NoteNumberFacts): boolean =>
  NOTE_NUMBER_FAMILIES.some((family) => family.applies(facts));
