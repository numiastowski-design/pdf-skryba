/** PDFs whose chosen pages lose text to a REAL trigger, no mock (16/11/2026, 17/11/2026). Each page shows one
 *  horizontal line in Helvetica; a page in `vertical` also shows two letters in a Type0 font encoded `Identity-V`
 *  (vertical writing), which our glyph builder refuses to place, so the WHOLE page loses its text (`unsupported`); a page
 *  in `unreadFont` also shows two codes in a Type0 font on an Adobe predefined CMap our reader does not decode
 *  (`90ms-RKSJ-H`), so only those codes are lost and the horizontal line stays (`font`); a page in `textless` shows no
 *  text at all, only a drawing, which the reader counts as a scanned page. The vertical font has no
 *  program, only a `/ToUnicode`: our reader names its glyphs from it. Built with a PDF writer, then frozen (14/12/2026):
 *  `fixtures/pdf-built/pdf-vertical-page/`, one file per page set a test asks for.
 *  NOT here: what the reader does with these pages (`pdf-source.ts`, `pdf-notices.ts#pdfTextUnreadNotices`).
 *  Called by: `pdf-text-unread.test.ts`. */

import { builtPdf } from "./built-pdf.test.support";

/** `pageCount` pages, each with a horizontal line; the pages whose number (1-based) is in `vertical` also write vertically. */
export const pdfWithVerticalPages = (pageCount: number, vertical: readonly number[]): Uint8Array =>
  pdfWithUnreadPages(pageCount, { vertical });

/** `pageCount` pages, each with a horizontal line; `vertical` pages also write vertically, `unreadFont` pages also paint
 *  in a font our reader cannot read; `textless` pages carry no text at all, only a drawing (all 1-based). */
export const pdfWithUnreadPages = (
  pageCount: number,
  chosen: { vertical?: readonly number[]; unreadFont?: readonly number[]; textless?: readonly number[] },
): Uint8Array =>
  builtPdf(
    "pdf-vertical-page",
    `${pageCount} pages${(["vertical", "unreadFont", "textless"] as const).map((key) => (chosen[key]?.length ? `, ${key} ${chosen[key].join("+")}` : "")).join("")}`,
  );
