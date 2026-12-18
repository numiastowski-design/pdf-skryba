/** WHY A PAGE'S TEXT IS MISSING, in the closed words the notices know. Moved out of `./pdf-source.ts` on 18/12/2026.
 *  Decides: the word of each error, by its class, code or closed tag, never by its message.
 *  NOT here: where the error is caught (`./pdf-source.ts#readPageGlyphs`), the notice (`./pdf-notices.ts`). */
import { ReaderError, type PdfTextUnreadReason } from "doc-ir";
import { GlyphBuilderAbstention } from "./glyph-positions";
import { IS_BOUND_REFUSAL, PdfObjectsRefusal } from "./pdf-objects/refusal";

/** Why a page's glyphs could not be built, CLASSIFIED from the error by its class, code or closed tag — never by its
 *  message, which is dropped. An abstention of the glyph builder is `unsupported`; a bound of ours that bit is `limit`
 *  (`FILE_UNSAFE`, or a bound of the object reader); any other refusal of ours is `damaged`; anything else `unexpected`. */
export function classifyTextUnreadReason(error: unknown): PdfTextUnreadReason {
  if (error instanceof GlyphBuilderAbstention) return "unsupported";
  if (error instanceof PdfObjectsRefusal) return IS_BOUND_REFUSAL[error.reason] ? "limit" : "damaged";
  if (error instanceof ReaderError) {
    if (error.code === "FILE_UNSAFE") return "limit";
    if (error.code === "EXTRACT_FAILED") return "damaged";
  }
  return "unexpected";
}
