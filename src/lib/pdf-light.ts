/**
 * The reader-free half of the package (`pdf-skryba/light`): the conservation check of a PDF and the types it speaks
 * in. It must load no PDF reader, no zip and no XML, so that a consumer checking text pays for none of them.
 *
 * How a consumer checks a PDF: it hands back the text it published, block by block (`PublishedPage`), and gets what
 * was lost, invented, glued or split, in the coordinates of its own blocks, never in its markup. The three repairs come
 * back as `PageEdit`s the caller applies itself: the library proves what changes and where; writing the page is the
 * caller's job, since only the caller knows its markup.
 */

export { conservationKey, lostWords, textConservation, wordKeysOf } from "doc-ir";
export type {
  ConservationRule,
  ConservationRun,
  ConservationVerdict,
  PageEdit,
  PageWordAt,
  PublishedPage,
  Respacing,
  SourceWordLink,
} from "doc-ir";

/** The three repairs, as DECISIONS: each says what to change and where, and writes nothing. `noWorse` and
 *  `joinNoWorse` are the deprecated names of the two checks, kept as aliases until 1.0. */
export { gluedWordEdits, isGluedRepairNoWorse, noWorse } from "../pipeline/glued-word-repair";
export { cutParagraphEdits, isParagraphJoinNoWorse, joinNoWorse } from "../pipeline/cut-paragraph-repair";
export { placeLostPassages } from "../pipeline/lost-text-repair";
export type { LostPassage } from "doc-ir";
export type { LostTextAbstention, LostTextInsertion } from "../pipeline/lost-text-repair";

/** The document the reader hands back, and what it could not publish. */
export type { IRBlock, IRDoc, IRTab, ImageRef, Inline, InlineMark, TableData } from "doc-ir";
export type { DocumentNotice, PageLanguage, PdfTextUnreadReason, PictureRefusal } from "doc-ir";
export { ReaderError } from "doc-ir";
export type { ReaderCountDetail } from "doc-ir";
export type { ReaderLimits } from "doc-ir";
export { MAX_PAYLOAD_BYTES } from "doc-ir";
export type { VisionPort, VisionResult } from "doc-ir";
export type { PageLabelOverride } from "doc-ir";
